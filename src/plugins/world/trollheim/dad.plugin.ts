import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { mayAttackNpc } from '@plugins/combat/core/npc-rules';
import { npcMeleeRoll, resolveMelee } from '@plugins/combat/core/rolls';
import { playerStrategy } from '@plugins/combat/core/strategies/player';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { BEAT_DAD, Stage, comesTo, hasMark, marks } from '@plugins/quests/troll-stronghold/stages';
import { Glide } from '@plugins/skills/agility/obstacles';
import { logger } from '@runejs/common';

/**
 * Dad, the trolls' champion, in his arena on the way up Trollheim: "He's honourable, though, and will let anyone that bests him travel
 * on" (Jagex's manual, article 2659, 2 November 2006), and he "does knock backs" (tip.it, 10 May 2006). How he does it is Lost City
 * 377's troll_champion.rs2: he fights one challenger at a time, swings his tree trunk once in three blows and sends them seven tiles
 * off, gives up when struck with fewer than twenty hitpoints left, and is whole again when they leave the arena.
 *
 * What a win opens is Troll Stronghold's; that he was beaten is kept for whoever has not begun it.
 */
const DAD = 'rs:dad';
const SPECTATOR = 'rs:troll_spectator';
const SPECTATORS_WITHIN = 16;

const YIELDS_UNDER = 20;
const LEASH = 25;
const ARENA = { west: 2897, south: 3598, east: 2924, north: 3628 };

const TRUNK = { animation: 1158, sound: 'rs:sound/troll_champion_swing', oneIn: 3 };
const FLIES_BACK = { animation: 1157, tiles: 7, from: 20, until: 40 };

/** From how far off he is heard to take up a challenge. */
const CALLS_WITHIN = 10;

/** Whom he fights. */
const challengers = new WeakMap<Npc, Player>();

const inArena = ({ position: { x, y, level } }: Player): boolean =>
    level === 0 && x >= ARENA.west && x <= ARENA.east && y >= ARENA.south && y <= ARENA.north;

/** What is said to who may not fight him, if anything. */
const mayNotFight = (player: Player, dad: Npc): string | undefined => {
    if (player.savedMetadata[BEAT_DAD]) {
        return "You don't need to fight him again.";
    }
    const challenger = challengers.get(dad);
    return challenger && challenger !== player ? 'Someone else is already fighting that.' : undefined;
};

const letGo = (dad: Npc, player: Player): void => {
    challengers.delete(dad);
    standDown(dad, player);
    player.outgoingPackets.hideHintIcon();
};

/** Lets go of a challenger who dies, logs out or leaves the arena. */
const watch = async (dad: Npc, player: Player): Promise<void> => {
    while (challengers.get(dad) === player) {
        await schedule(1);
        if (challengers.get(dad) === player && (!activeWorld.playerOnline(player) || !dad.exists || isDying(player) || !inArena(player))) {
            letGo(dad, player);
        }
    }
};

/** Kept with the player whether they have been asked to come here or not; the quest goes on for whoever has. */
const isBeatenBy = (player: Player): void => {
    player.savedMetadata[BEAT_DAD] = true;
    comesTo(player, Stage.beatDad);
};

/** Begins the fight, and leaves it to run: whoever calls has a click to finish. */
const fight = (dad: Npc, player: Player): void => {
    if (challengers.has(dad) || !turnOn(dad, player, { leash: LEASH })) {
        return;
    }
    challengers.set(dad, player);
    player.outgoingPackets.showNpcHintIcon(dad);
    watch(dad, player).catch(error => logger.error('Error watching over the fight with Dad', error));
};

/** Where another of him comes, and for how long: longer only for a fight that is not over. */
const COMES_AT = new Position(2912, 3613, 0);
const STAYS = 1000;
const awaited = new WeakSet<Player>();

const goesAgain = async (dad: Npc): Promise<void> => {
    await schedule(STAYS);
    while (dad.exists && (challengers.has(dad) || isDying(dad))) {
        await schedule(1);
    }
    if (dad.exists) {
        dad.despawn();
    }
};

/**
 * One of him who fights nobody else: there is another for whoever comes while he is at it, or dead (quest_troll.rs2, at either end of the
 * arena), or a single challenger would hold up everybody's quest.
 */
export const dadFor = async (player: Player): Promise<Npc | undefined> => {
    if (awaited.has(player)) {
        return undefined;
    }
    const { instanceId } = player.instance;
    const dads = activeWorld.findNpcsByKey(DAD, instanceId).filter(dad => dad.exists && !isDying(dad));
    const free = dads.find(dad => challengers.get(dad) === player) ?? dads.find(dad => !challengers.has(dad));
    if (free) {
        return free;
    }
    awaited.add(player);
    try {
        const another = await activeWorld.spawnNpc(DAD, COMES_AT.copy(), 'SOUTH', 5, player.instance, { respawn: false });
        void goesAgain(another);
        return another;
    } finally {
        awaited.delete(player);
    }
};

/** He sets upon whoever would leave his arena without having beaten him (the arena's doors, trollheim.plugin.ts). */
export const dadSetsUpon = async (player: Player): Promise<void> => {
    if (player.savedMetadata[BEAT_DAD]) {
        return;
    }
    const dad = await dadFor(player);
    if (dad) {
        marks(player, 'tookUpHisChallenge');
        fight(dad, player);
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    if (challengers.has(npc) || player.savedMetadata[BEAT_DAD] || hasMark(player, 'tookUpHisChallenge')) {
        player.sendMessage("He doesn't seem interested in talking right now.");
        return;
    }
    let accepted = false;
    const accept = execute(() => {
        accepted = true;
    });
    await dialogue(
        [player, { npc, key: 'dad' }],
        [
            dad => [Mood.neutral, 'What tiny human do in troll arena?\nDad challenge human to fight!'],
            options => [
                'Why are you called Dad?',
                [player => [Mood.confused, 'Why are you called Dad?'], dad => [Mood.happy, 'Troll named after first thing try to eat!']],
                'I accept your challenge!',
                [accept, player => [Mood.happy, 'I accept your challenge!'], dad => [Mood.happy, 'Tiny human brave. Dad squish!']],
                'Eek! No thanks.',
                [player => [Mood.scared, 'Eek! No thanks.'], dad => [Mood.angry, 'Coward. Dad wait for braver fighter.']],
            ],
        ],
    );
    if (accepted) {
        marks(player, 'tookUpHisChallenge');
        fight(npc, player);
    }
};

/** Struck without a word, he takes it for a challenge, and the blow waits until he has said so; the first time only. */
const attack: npcInteractionActionHandler = async ({ player, npc }) => {
    if (challengers.get(npc) !== player) {
        const refusal = mayNotFight(player, npc);
        if (refusal) {
            player.sendMessage(refusal);
            return;
        }
        if (!hasMark(player, 'tookUpHisChallenge')) {
            marks(player, 'tookUpHisChallenge');
            if (!(await dialogue([player, { npc, key: 'dad' }], [dad => [Mood.happy, 'Tiny human brave. Dad squish!']]))) {
                return;
            }
        }
        fight(npc, player);
    }
    if (challengers.get(npc) === player && mayAttackNpc(player, npc)) {
        startCombat(player, npc, playerStrategy(player));
    }
};

setAttackRule('dad', (player: Player, target: Actor) => {
    if (!isNpc(target) || target.key !== DAD) {
        return undefined;
    }
    return mayNotFight(player, target) ?? (challengers.get(target) === player ? undefined : '');
});

const swing: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || randomBetween(1, TRUNK.oneIn) !== 1) {
        return;
    }
    replace(async () => {
        npc.playAnimation(TRUNK.animation);
        target.playSound(TRUNK.sound);
        queueHit(target, await resolveMelee(npc, target, npcMeleeRoll(npc)));
        await flyBack(npc, target);
    });
};

/** Away from his middle, straight or aslant, if nothing stands in the way; always facing east, as Lost City has it. */
const flyBack = async (dad: Npc, player: Player): Promise<void> => {
    if (player.delayManager.isDelayed()) {
        return;
    }
    player.interrupt('interaction');
    player.walkingQueue.clear();
    const [x, y] = [dad.position.x + 1, dad.position.y + 1];
    const to = new Position(
        x + Math.sign(player.position.x - x) * FLIES_BACK.tiles,
        y + Math.sign(player.position.y - y) * FLIES_BACK.tiles,
        player.position.level,
    );
    player.playAnimation({ id: FLIES_BACK.animation, delay: FLIES_BACK.from });
    if (!player.position.equals(to) && hasLineOfWalk(player.position, to, player.instance)) {
        player.exactMove(to, FLIES_BACK.until, Glide.EAST, false, FLIES_BACK.from);
    }
    await player.delayManager.scriptDelay(1);
};

const struck: combatHitActionHandler = ({ source, target, hit }) => {
    const [dad, player] = [target as Npc, source as Player];
    if (challengers.get(dad) !== player) {
        return;
    }
    const before = hitpointsOf(dad) + hit.damage;
    if (hit.unseen || before >= YIELDS_UNDER) {
        player.outgoingPackets.showNpcHintIcon(dad);
        return;
    }
    letGo(dad, player);
    isBeatenBy(player);
    player.interrupt('interaction');
    yields(dad, player, before).catch(error => logger.error('Error as Dad gave up', error));
};

/** He stands where he gave up until he is answered, and only then strolls home; Lost City has him stand there for good. */
const yields = async (dad: Npc, player: Player, left: number): Promise<void> => {
    let goesOn = false;
    dad.haltRandomMovement();
    await dialogue(
        [player, { npc: dad, key: 'dad' }],
        [
            dad => [Mood.scared, 'Stop! You win. Not hurt Dad.'],
            options => [
                "I'll be going now.",
                [player => [Mood.happy, "I'll be going now."]],
                "I'm not done yet! Prepare to die!",
                [
                    execute(() => {
                        goesOn = true;
                    }),
                    player => [Mood.angry, "I'm not done yet! Prepare to die!"],
                ],
            ],
        ],
    );
    if (goesOn && !challengers.has(dad)) {
        setHitpoints(dad, left);
        fight(dad, player);
        return;
    }
    if (!challengers.has(dad)) {
        dad.resumeWandering();
    }
};

/** One mighty blow may kill him before he can give up: then those who watched avenge him. */
const killed: npcDefeatActionHandler = ({ npc, killer }) => {
    challengers.delete(npc);
    if (!killer || !isPlayer(killer)) {
        return;
    }
    killer.outgoingPackets.hideHintIcon();
    isBeatenBy(killer);
    for (const other of activeWorld.findNearbyNpcs(npc.position, SPECTATORS_WITHIN * 2 + 1, npc.instance.instanceId)) {
        if (other.exists && other.key.startsWith(SPECTATOR)) {
            turnOn(other, killer);
        }
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:dad',
    hooks: [
        // Behind any quest that speaks through him
        { type: 'npc_interaction', npcs: DAD, options: 'talk-to', walkTo: true, mayPass: true, priority: -20, handler: talk },
        { type: 'npc_interaction', npcs: DAD, options: 'attack', walkTo: true, approachRange: CALLS_WITHIN, handler: attack },
        { type: 'npc_attack', npcs: DAD, handler: swing },
        // After whatever has him strike back at the same blow
        { type: 'combat_hit', npcs: DAD, sources: 'player', targets: 'npc', priority: -100, handler: struck },
        { type: 'npc_defeat', npcs: DAD, handler: killed },
    ],
};

export default plugin;
