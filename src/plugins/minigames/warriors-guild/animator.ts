import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { callOffFight } from '@plugins/combat/core/call-off';
import { combatStateOf, hitpointsOf, inCombat, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { loseBlowsOnTheWay } from '@plugins/combat/core/departure';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The two magical animators: a full helm, platebody and platelegs of one plain metal rise and fight whoever laid them there (Jagex's
 * manual, article 2626). What each metal's armour can do, and what is left of it, stands with the NPCs. Every tick of it is recorded, four
 * times from the laying down and seven from the rising (OSRS 3276, 3138).
 */
export const ANIMATOR = 'rs:object/15621';
const METALS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune'] as const;
export type Metal = (typeof METALS)[number];
const armourOf = (metal: Metal): string => `rs:animated_${metal}_armour`;
export const ANIMATED = METALS.map(armourOf);

/** What makes a suit. */
export const suitOf = (metal: Metal): string[] => [`rs:${metal}_full_helm`, `rs:${metal}_platebody`, `rs:${metal}_platelegs`];
/** How many pieces that is. */
const SUIT = 3;
/** The metal whose suit the item is a piece of; none for trimmed, white or any other armour. */
export const metalOf = (itemId: number): Metal | undefined => METALS.find(metal => suitOf(metal).some(piece => gameId(piece) === itemId));

const Seq = { LAYS_DOWN: 827, STEPS_BACK: 820, ARMS: 4161, RISES: 4166 };
const Sound = {
    LAYS_DOWN: { name: 'rs:sound/equip_body', delay: 10 },
    HUMS: 'rs:sound/warguild_animate',
    ALIVE: 'rs:sound/warguild_animate_alive',
};
const VANISHES = 'You place your armour on the platform where it disappears...';
const HUMS = 'The animator hums; something appears to be working...';
const LACKS_A_PIECE = 'You need a suitable platebody, legs and full helm of the same type to activate the armour animator.';
const STEP_BACK_CYCLES = 60;
const SOUTH = 0;

const CORNER = new Position(2849, 3534, 0);
/** Long enough to cross the room. */
const RUNS_FOR = 20;
const NEARLY_BEATEN = 0.1;
const RUNS_ONE_IN = 5;

/** How long it goes on unbeaten: five minutes. */
const LIVES_FOR = 500;

/** Whose armour each is. */
const owners = new WeakMap<Npc, Player>();
const alive = new WeakMap<Player, Npc>();
/** Those whose armour is on its way. */
const animating = new WeakSet<Player>();

setAttackRule('warriors-guild-armour', (player, target) => {
    const owner = isNpc(target) ? owners.get(target) : undefined;
    // UNVERIFIED (WG-56): the words, 2009scape's. A film of somebody trying it would settle them
    return owner && owner !== player ? "This isn't your armour to attack." : undefined;
});
/** Nearly beaten, running for the corner. */
const running = new WeakSet<Npc>();
setAttackRule('warriors-guild-armour-running', (_player, target) => (isNpc(target) && running.has(target) ? '' : undefined));
setHuntRule('warriors-guild-armour', (npc, player) => !owners.has(npc) || owners.get(npc) === player);

const KEPT = 'warriorsGuildArmourKept';
/** The suits Shanomi has picked up for the player. */
export const suitsKept = (player: Player): Metal[] => (player.savedMetadata[KEPT] as Metal[] | undefined) ?? [];
export const hasRoomForSuit = (player: Player): boolean => player.inventory.getOpenSlotCount() >= SUIT;
/** Hands one of them back, if there is room for it. */
export const handBack = (player: Player): void => {
    const [metal, ...rest] = suitsKept(player);
    if (metal && hasRoomForSuit(player)) {
        suitOf(metal).forEach(piece => player.giveItem(piece));
        player.savedMetadata[KEPT] = rest;
    }
};

/** Takes it out of the world, unless it is beaten already. Whether it went by this. */
const goes = (armour: Npc): boolean => {
    if (!armour.exists || isDying(armour)) {
        return false;
    }
    armour.despawn();
    return true;
};

/**
 * What ends it but its defeat. Unbeaten for five minutes it is gone, and Shanomi has it. Its owner leaving the world or dying loses it:
 * "you will NOT get it back" (RuneScape wiki, May 2007), "If kill you the armour does, also lose armour you will" (Shanomi).
 *
 * UNVERIFIED (WG-57): the five minutes and that Shanomi keeps it, which the OSRS wiki has undated. A film of 2006-07 of either would
 * settle them.
 */
const watchOver = (armour: Npc, player: Player, metal: Metal): void => {
    owners.set(armour, player);
    alive.set(player, armour);
    const stopListening = player.onLogout(() => goes(armour));
    armour.onLeave(() => {
        stopListening();
        alive.delete(player);
        if (!player.hasLeft) {
            player.outgoingPackets.hideHintIcon();
        }
    });
    void activeWorld.ticks(LIVES_FOR).then(() => {
        if (goes(armour)) {
            player.savedMetadata[KEPT] = [...suitsKept(player), metal];
        }
    });
};

export const ownerDied: playerDeathActionHandler = ({ player }) => {
    const armour = alive.get(player);
    if (armour) {
        goes(armour);
    }
};

/**
 * How far the player steps back.
 *
 * UNVERIFIED (WG-10): what decides it. Of four recorded two went two tiles and two went one, all from the same tile; ours goes either way by chance.
 */
const stepsBack = (player: Player, animator: LandscapeObject): void => {
    const to = new Position(animator.x, animator.y + 1 + randomBetween(1, 2), animator.level);
    player.exactMove(to, STEP_BACK_CYCLES, SOUTH);
    player.playAnimation(Seq.STEPS_BACK);
};

const isBeside = (armour: Npc, player: Player): boolean =>
    Math.abs(armour.position.x - player.position.x) + Math.abs(armour.position.y - player.position.y) === 1;

/** Where it stands one step off, it turns to its owner a tick after its words and comes for them two ticks later. */
const LOOKS_AFTER = 1;
const COMES_AFTER = 2;

/** Sets upon its owner, whom it strikes on the next tick when they stand beside it. */
const setsUpon = async (armour: Npc, player: Player): Promise<void> => {
    if (!isBeside(armour, player)) {
        try {
            await armour.tickQueue.requestTicks({ ticks: LOOKS_AFTER });
            armour.face(player, false);
            await armour.tickQueue.requestTicks({ ticks: COMES_AFTER });
        } catch {
            // Gone from the world
            return;
        }
    }
    // Struck meanwhile, it strikes back already
    if (!inCombat(armour)) {
        turnOn(armour, player);
    }
};

const animate = async (player: Player, animator: LandscapeObject, metal: Metal): Promise<void> => {
    const nextTick = (): Promise<void> => player.delayManager.scriptDelay(0);
    suitOf(metal).forEach(piece => player.removeFirstItem(piece));
    player.playAnimation(Seq.LAYS_DOWN);
    player.playSound(Sound.LAYS_DOWN.name, 1, Sound.LAYS_DOWN.delay);
    void dialogue([player], [text => `${VANISHES}\n `], { held: true });
    await nextTick();

    stepsBack(player, animator);
    player.playSound(Sound.HUMS);
    void dialogue([player], [text => `${VANISHES}\n${HUMS}`], { held: true });
    await nextTick();

    player.instance.animateGameObject(animator, Seq.ARMS);
    player.playSound(Sound.ALIVE);
    await nextTick();

    const platform = new Position(animator.x, animator.y, animator.level);
    const armour = await activeWorld.spawnNpc(armourOf(metal), platform, 'NORTH', 0, player.instance, { respawn: false });
    watchOver(armour, player, metal);
    armour.playAnimation(Seq.RISES);
    player.outgoingPackets.showNpcHintIcon(armour);
    await nextTick();

    armour.teleport(new Position(animator.x, animator.y + 1, animator.level));
    armour.say("I'm ALIVE!");
    player.interfaceState.closeAllSlots();
    await setsUpon(armour, player);
};

/** Shanomi on whatever else is laid there (OSRS wiki, Transcript:Shanomi; the faces are ours, WG-54). */
const onlyPlainPlate = (player: Player): Promise<unknown> =>
    dialogue(
        [player, { npc: 'rs:shanomi', key: 'shanomi' }],
        [
            shanomi => [
                Mood.neutral,
                `Plain full plate armour in those machines only you may use, of appropriate materials. When other items used, bad things happen, yes!`,
            ],
            player => [
                Mood.quiz,
                `Okay, so I can only use plain full plate armour of appropriate materials, no trimmed armour or unusual kit?`,
            ],
            shanomi => [Mood.neutral, `It is as you say.`],
        ],
    );

export const useAnimator: itemOnObjectActionHandler = async ({ player, item, object }) => {
    const metal = metalOf(item.itemId);
    if (!metal) {
        await onlyPlainPlate(player);
        return;
    }
    if (!suitOf(metal).every(piece => player.inventory.has(piece))) {
        await dialogue([player], [text => LACKS_A_PIECE]);
        return;
    }
    if (alive.has(player) || animating.has(player)) {
        // UNVERIFIED (WG-56): the words, 2009scape's
        player.sendMessage('You already have a set animated.');
        return;
    }
    animating.add(player);
    try {
        await animate(player, object, metal);
    } finally {
        animating.delete(player);
    }
};

/** Whether a suit left with so many of its hitpoints takes to its heels at this blow. */
export const losesHeart = (left: number, of: number): boolean =>
    left > 0 && left < of * NEARLY_BEATEN && randomBetween(1, RUNS_ONE_IN) === 1;

/** Whether it could set out for the corner: between its two posts its owner may stand on the only way there is. */
const hasWayOut = ({ pathfinding, position }: Npc): boolean => {
    const first = pathfinding.search(RUNS_FOR).to((x, y) => x === CORNER.x && y === CORNER.y)?.[0];
    return !!first && pathfinding.canStep(position, new Position(first.x, first.y, position.level));
};

/** To the corner, fighting nobody and not to be hit on the way; there, or where it is held up, it turns on its owner again. */
const runsAway = async (armour: Npc, owner: Player): Promise<void> => {
    running.add(armour);
    const state = combatStateOf(armour);
    state.laidLow = true;
    callOffFight(armour, owner);
    loseBlowsOnTheWay(armour);
    armour.face(null);
    // Onto the very tile: `walkTo` of an actor stops beside it
    armour.pathfinding.walkTo(CORNER, { pathingSearchRadius: RUNS_FOR });
    try {
        for (let tick = 0; tick < RUNS_FOR && armour.walkingQueue.moving() && !armour.walkingQueue.heldUp; tick++) {
            await armour.tickQueue.requestTicks({ ticks: 1 });
        }
        armour.walkingQueue.clear();
    } catch {
        // Gone from the world
        return;
    }
    running.delete(armour);
    state.laidLow = false;
    if (alive.get(owner) === armour) {
        turnOn(armour, owner);
    }
};

/**
 * One that was nearly beaten ran away at times, until OSRS took it out on 24 August 2017.
 *
 * UNVERIFIED (WG-O12): below which hitpoints, how often, where to, and that it cannot be hit meanwhile, which are 2009scape's; and that
 * it fights on from there, which is ours. A film of 2006-07 with such a fight would settle them.
 */
export const armourStruck: combatHitActionHandler = ({ target }) => {
    const armour = target as Npc;
    const owner = owners.get(armour);
    if (owner && !running.has(armour) && losesHeart(hitpointsOf(armour), maxHitpointsOf(armour)) && hasWayOut(armour)) {
        void runsAway(armour, owner);
    }
};
