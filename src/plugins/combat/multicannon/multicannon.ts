import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import { findQuest } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { projectileLockOn } from '@engine/world/actor/util';
import { hasLineOfSight, hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeItems } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { hitpointsOf, isDying } from '../core/combat-state';
import { queueHit } from '../core/hits';
import { npcDetailsOf } from '../core/npc-details';
import { isStruckBeside, mayAttackNpc } from '../core/npc-rules';
import { flightCycles, showProjectile } from '../core/projectiles';
import { playerMeleeRoll, playerRangedRoll, strikesHome } from '../core/rolls';
import { isRangedWeapon, wieldedWeapon } from '../core/weapons';
import { DIRECTION_COUNT, FARTHEST, fireSequence, targetOf, turnSequence } from './aim';
import { REFUSED_IN_COPIES, refusalAt } from './places';

/**
 * The dwarf multicannon: four parts put together on the ground, up to 30 cannonballs in it, and it turns and shoots at the monsters about
 * it by itself. The rules are Jagex's manual of 2 November 2006 (articles 2001 and 2188) and Lost City 377's scripts, which cite films;
 * the words are on film but where marked (TeQXQDaawO0, 24 July 2006, 3:43 to 8:37; aJDlEmyPpk8, 8 July 2006, 2:19; WWyNTsMXjTE, 23
 * September 2006; 5itKFWuomiM, 1 December 2005); the ticks, sequences and sounds are recorded in OSRS (535 shots of 16 cannons).
 *
 * UNVERIFIED (CB-52): how long one stands: 25 minutes from its last part, Lost City 377's and OSRS's. Jagex has "a certain amount of
 * time"; the RuneScape wiki of 2007 "about 400 shots", then "above 1000". And what is said as it goes: the line is of 6 May 2009; the
 * wiki of 11 August 2007 has a warning before, of which no words are known. A film of one decaying before 2008 would settle both.
 */
export const PARTS = ['rs:cannon_base', 'rs:cannon_stand', 'rs:cannon_barrels', 'rs:cannon_furnace'] as const;
export const BALL = 'rs:cannonball';
/** What stands there with so many parts. */
const OBJECTS = [7, 8, 9, 6];
const ADDED = ['You place the cannon base on the ground.', 'You add the stand.', 'You add the barrels.', 'You add the furnace.'];
const LACKS = ['', 'This cannon needs its stand.', 'This cannon needs its barrels.', 'This cannon needs its furnace.'];
const FREE_SPACES = [
    '',
    'one free inventory spaces',
    'two free inventory spaces',
    'three free inventory spaces',
    '4 free inventory spaces',
];

export const HOLDS = 30;
export const STANDS_TICKS = 2500;
const HITS_UP_TO = 30;
/** Half of what other shots teach, and nothing in Hitpoints ("less experience", the RuneScape wiki, 4 November 2006; the rate is OSRS's). */
const EXPERIENCE = 2;
const LANDS_AFTER = 1;
const STEPS_BACK = 2;
const STEP_BACK_TICKS = 4;

const STOOPS = 827;
const SOUNDS = { setup: 2876, turn: 2877, fire: 1667, pick: 2581, radius: 10 };
const BALL_GRAPHIC = 53;
const BALL_FLIES = { startHeight: 36, endHeight: 35, delay: 0, slope: 2, offset: 11, length: 25, step: 5 };

export const QUEST = 'rs:dwarf_cannon';

/** In a player's save: how many parts they have standing somewhere. It outlives the cannon, and is their claim to another. */
const PARTS_KEY = 'multicannonParts';
/** And how many balls are in it: they are in the next one, should this one be lost (Lost City 377 and OSRS). */
const BALLS_KEY = 'multicannonBalls';

interface Cannon {
    readonly owner: string;
    /** Its south-west tile. */
    readonly at: Position;
    parts: number;
    object: LandscapeObject;
    /** The world tick it is gone. */
    goneAt: number;
    /** The way it faces while it turns; null as it stands still. */
    facing: number | null;
}

/** Every cannon in a world, by its owner's name: they stand there with or without them. */
interface Emplacements {
    cannons: Map<string, Cannon>;
    keepingTime: boolean;
}
const inWorlds = new WeakMap<World, Emplacements>();
const emplacements = (): Emplacements => {
    let here = inWorlds.get(activeWorld);
    if (!here) {
        here = { cannons: new Map(), keepingTime: false };
        inWorlds.set(activeWorld, here);
    }
    return here;
};

const noted = (player: Player, key: string): number => Number(player.savedMetadata[key]) || 0;
const note = (player: Player, key: string, amount: number): void => {
    if (amount > 0) {
        player.savedMetadata[key] = amount;
    } else {
        delete player.savedMetadata[key];
    }
};
/** The parts a player has laid out and not picked up, whether they still stand or are lost. */
export const partsOut = (player: Player): number => noted(player, PARTS_KEY);
export const ballsIn = (player: Player): number => noted(player, BALLS_KEY);

export const cannonOf = (player: Player): Cannon | undefined => emplacements().cannons.get(player.username);

const middleOf = ({ at }: Cannon): Position => new Position(at.x + 1, at.y + 1, at.level);

/** Whether the player has done the dwarves' quest. While the server does not have it nobody has, and there are no cannons. */
export const mayUseCannons = (player: Player): boolean =>
    findQuest(QUEST) !== null && questStageReached(questProgressOf(player, QUEST), 'complete');

const heard = (cannon: Cannon, sound: number): void =>
    activeWorld.playLocationSound(cannon.at, activeWorld.globalInstance.instanceId, sound, 1, SOUNDS.radius, SOUNDS.radius);

const objectOf = ({ x, y, level }: Position, parts: number): LandscapeObject => ({
    objectId: OBJECTS[parts - 1],
    x,
    y,
    level,
    type: 10,
    orientation: 0,
});

/** Shows a cannon with so many parts, and has it stand its time from now. */
const stand = (cannon: Cannon, parts: number): void => {
    const { globalInstance } = activeWorld;
    globalInstance.despawnGameObject(cannon.object);
    cannon.parts = parts;
    cannon.object = objectOf(cannon.at, parts);
    cannon.goneAt = activeWorld.currentTick + STANDS_TICKS;
    globalInstance.spawnGameObject(cannon.object);
};

const takeAway = (cannon: Cannon): void => {
    emplacements().cannons.delete(cannon.owner);
    cannon.facing = null;
    activeWorld.globalInstance.despawnGameObject(cannon.object);
};

const ROUND_ABOUT = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => [dx, dy] as const));

/** Whether nine tiles are free of all that is built or put there, with nothing between them. */
const hasRoom = (middle: Position): boolean => {
    const { globalInstance } = activeWorld;
    const tile = (dx: number, dy: number): Position => new Position(middle.x + dx, middle.y + dy, middle.level);
    const clear = ([dx, dy]: readonly [number, number]): boolean => {
        const at = tile(dx, dy);
        const put = globalInstance.getInstancedChunk(at).mods.get(at.key)?.spawnedObjects ?? [];
        return canStandAt(globalInstance, at) && put.length === 0 && hasLineOfWalk(middle, at) && hasLineOfWalk(at, middle);
    };
    const overAnother = [...emplacements().cannons.values()].some(({ at }) => {
        const [x, y] = [at.x + 1 - middle.x, at.y + 1 - middle.y];
        return at.level === middle.level && Math.max(Math.abs(x), Math.abs(y)) < 3;
    });
    return !overAnother && ROUND_ABOUT.every(clear);
};

/** A tile just outside the nine, to stand back on. */
const stepBackTo = (player: Player, middle: Position): Position | undefined => {
    const ring: Position[] = [];
    for (let dx = -STEPS_BACK; dx <= STEPS_BACK; dx++) {
        for (let dy = -STEPS_BACK; dy <= STEPS_BACK; dy++) {
            const at = new Position(middle.x + dx, middle.y + dy, middle.level);
            if (
                Math.max(Math.abs(dx), Math.abs(dy)) === STEPS_BACK &&
                canStandAt(player.instance, at) &&
                hasLineOfWalk(middle, at) &&
                hasLineOfWalk(at, middle)
            ) {
                ring.push(at);
            }
        }
    }
    return ring.length ? ring[randomBetween(0, ring.length - 1)] : undefined;
};

export const setUp = async (player: Player): Promise<void> => {
    if (!mayUseCannons(player)) {
        // UNVERIFIED (CB-53): both lines, OSRS's by way of Lost City. A film of somebody without the quest trying would settle them
        player.sendMessage(["You can't set up this cannon.", 'You need to complete the Dwarf Cannon quest.']);
        return;
    }
    if (partsOut(player)) {
        // UNVERIFIED (CB-53): both lines, OSRS's by way of Lost City. A film of a second one tried would settle them
        player.sendMessage([
            'You cannot construct more than one Cannon at a time.',
            'If you have lost your Cannon, go and see the Dwarf Cannon engineer.',
        ]);
        return;
    }
    const middle = player.position.copy();
    const refusal = player.instance === activeWorld.globalInstance ? refusalAt(middle) : REFUSED_IN_COPIES;
    if (refusal) {
        player.sendMessage(refusal);
        return;
    }
    const back = hasRoom(middle) ? stepBackTo(player, middle) : undefined;
    if (!back) {
        // On film: video WWyNTsMXjTE, 23 September 2006, at 3:35
        player.sendMessage("There isn't enough space to set up here.");
        return;
    }
    await onObstacle(player, async () => {
        player.pathfinding.walkTo(back, {});
        for (let tick = 0; tick < STEP_BACK_TICKS && !player.position.equals(back); tick++) {
            await activeWorld.ticks(1);
        }
    });
    if (player.hasLeft || partsOut(player) || !hasRoom(middle) || player.removeFirstItem(gameId(PARTS[0])) === -1) {
        return;
    }
    const at = new Position(middle.x - 1, middle.y - 1, middle.level);
    const cannon: Cannon = { owner: player.username, at, parts: 0, object: objectOf(at, 1), goneAt: 0, facing: null };
    emplacements().cannons.set(player.username, cannon);
    player.face(middle);
    put(player, cannon, 1);
    void keepTime();
};

const put = (player: Player, cannon: Cannon, parts: number): void => {
    note(player, PARTS_KEY, parts);
    stand(cannon, parts);
    player.playAnimation(STOOPS);
    heard(cannon, SOUNDS.setup);
    player.sendMessage(ADDED[parts - 1]);
};

/** The player's own cannon, at the object they have clicked; undefined at somebody else's. */
const ownAt = (player: Player, { x, y, level }: LandscapeObject): Cannon | undefined => {
    const cannon = cannonOf(player);
    return cannon && cannon.at.equals(new Position(x, y, level)) ? cannon : undefined;
};

/** On film: video aJDlEmyPpk8, 8 July 2006, at 2:19. */
const NOT_YOURS = "That isn't your cannon!";

export const addTo = (player: Player, object: LandscapeObject, itemId: number): void => {
    const cannon = ownAt(player, object);
    if (!cannon) {
        player.sendMessage(NOT_YOURS);
        return;
    }
    if (itemId === gameId(BALL)) {
        load(player, cannon);
        return;
    }
    const next = PARTS[cannon.parts];
    if (!next || itemId !== gameId(next)) {
        // UNVERIFIED (CB-53): the words, OSRS's by way of Lost City. On film (TeQXQDaawO0, 24 July 2006, at 3:46) a wrong part gives
        // "Nothing interesting happens."; which part that was cannot be seen
        player.sendMessage(LACKS[cannon.parts] || 'Nothing interesting happens.');
        return;
    }
    if (player.removeFirstItem(itemId) !== -1) {
        put(player, cannon, cannon.parts + 1);
    }
};

const load = (player: Player, cannon: Cannon): void => {
    const balls = ballsIn(player);
    if (cannon.parts < PARTS.length) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (balls >= HOLDS) {
        // UNVERIFIED (CB-53): the words, OSRS's by way of Lost City
        player.sendMessage('The cannon is already full of ammo.');
        return;
    }
    const amount = takeItems(player, gameId(BALL), HOLDS - balls);
    if (amount < 1) {
        return;
    }
    note(player, BALLS_KEY, balls + amount);
    // "1 cannonballs" too: on film, video 5itKFWuomiM, 1 December 2005, at 2:03
    player.sendMessage(`You load the cannon with ${amount} cannonballs.`);
};

export const pickUp = (player: Player, object: LandscapeObject): void => {
    const cannon = ownAt(player, object);
    if (!cannon) {
        player.sendMessage(NOT_YOURS);
        return;
    }
    if (player.inventory.getOpenSlotCount() < cannon.parts) {
        // UNVERIFIED (CB-53): the words, OSRS's by way of Lost City
        player.sendMessage(`You need ${FREE_SPACES[cannon.parts]} to pick that up.`);
        return;
    }
    takeAway(cannon);
    note(player, PARTS_KEY, 0);
    PARTS.slice(0, cannon.parts).forEach(part => player.giveItem(gameId(part)));
    const balls = ballsIn(player);
    if (cannon.parts === PARTS.length && balls > 0) {
        note(player, BALLS_KEY, 0);
        giveOrDrop(player, { itemId: gameId(BALL), amount: balls });
    }
    player.playSound(SOUNDS.pick);
    player.sendMessage(['You pick up the cannon,', "It's really heavy."]);
};

export const startFiring = (player: Player, object: LandscapeObject): void => {
    const cannon = ownAt(player, object);
    if (!cannon) {
        player.sendMessage(NOT_YOURS);
    } else if (cannon.facing !== null) {
        player.sendMessage('Your cannon is already firing.');
    } else if (!ballsIn(player)) {
        player.sendMessage('Your cannon is out of ammo!');
    } else {
        cannon.facing = 0;
    }
};

/**
 * A cannon goes with its owner's death: it "can be claimed if you either die whilst it is set up, or it rusts" (Jagex's manual, 2188).
 *
 * UNVERIFIED (CB-83): that it is gone from where it stood, as it would be had twice otherwise. In Lost City 377 and OSRS it stands on. A film of 2006 of an owner's
 * death beside their cannon would settle it.
 */
export const loseWithItsOwner = (player: Player): void => {
    const cannon = cannonOf(player);
    if (cannon) {
        takeAway(cannon);
    }
};

/** The parts of a cannon that is lost, handed over anew and the claim to them settled; none where nothing is lost. */
export const replaceLost = (player: Player): number => {
    const parts = cannonOf(player) ? 0 : partsOut(player);
    note(player, PARTS_KEY, 0);
    PARTS.slice(0, parts).forEach(part => player.giveItem(gameId(part)));
    return parts;
};

/**
 * The monsters who break a cannon set up against them, and the fire they do it with: the King Black Dragon (Jagex's own forum of 2004 by
 * way of Lost City; the RuneScape wiki, 4 March 2007: "will destroy the cannon with a fireball") and the Kalphite Queen (the same page;
 * recorded in OSRS at the fourth shot at her).
 *
 * UNVERIFIED (CB-54): the odds, one in four each time it shoots at them, Lost City's guess. A few films of it would settle them.
 */
const BREAKERS: Record<string, { graphic: number; startHeight: number; delay: number; length: number; slope: number }> = {
    'rs:king_black_dragon': { graphic: 393, startHeight: 92, delay: 51, length: 50, slope: 16 },
    'rs:kalphite_queen': { graphic: 280, startHeight: 24, delay: 10, length: 15, slope: 10 },
    'rs:kalphite_queen:1160': { graphic: 280, startHeight: 24, delay: 10, length: 15, slope: 10 },
};
const BREAKS_ONE_IN = 4;

const broken = (owner: Player, cannon: Cannon, npc: Npc): boolean => {
    const breaker = BREAKERS[npc.key];
    if (!breaker || randomBetween(1, BREAKS_ONE_IN) !== 1) {
        return false;
    }
    const { graphic, delay, length, ...profile } = breaker;
    showProjectile(
        { from: npc.position, to: middleOf(cannon), lockon: 0, instanceId: activeWorld.globalInstance.instanceId },
        graphic,
        delay + length,
        { ...profile, endHeight: 31, delay, offset: 255, length, step: 0 },
    );
    takeAway(cannon);
    owner.sendMessage('Your cannon has been destroyed!');
    return true;
};

/** The tile a ball is sent to: the middle of the monster, though it is aimed and timed by its south-west one (recorded, 199 of 199 at two-tile ones). */
const bodyOf = ({ position, size }: Npc): Position =>
    new Position(position.x + Math.floor(size / 2), position.y + Math.floor(size / 2), position.level);

const shoot = async (owner: Player, cannon: Cannon, npc: Npc, facing: number): Promise<void> => {
    note(owner, BALLS_KEY, ballsIn(owner) - 1);
    const from = middleOf(cannon);
    const distance = Math.max(Math.abs(npc.position.x - from.x), Math.abs(npc.position.y - from.y));
    activeWorld.globalInstance.animateGameObject(cannon.object, fireSequence(facing));
    heard(cannon, SOUNDS.fire);
    showProjectile(
        { from, to: bodyOf(npc), lockon: projectileLockOn(npc), instanceId: activeWorld.globalInstance.instanceId },
        BALL_GRAPHIC,
        flightCycles(BALL_FLIES, distance),
        BALL_FLIES,
    );
    // By the owner's own accuracy, with what they hold: "%damagetype" to Lost City, and OSRS's Mod Ash in 2015 to 2020
    const [roll, means] = isRangedWeapon(wieldedWeapon(owner))
        ? ([playerRangedRoll(owner), 'ranged'] as const)
        : ([playerMeleeRoll(owner), 'melee'] as const);
    const damage = (await strikesHome(owner, npc, roll, means)) ? randomBetween(0, HITS_UP_TO) : 0;
    const taken = Math.min(damage, hitpointsOf(npc));
    if (taken > 0) {
        owner.skills.addExp(Skill.RANGED, taken * EXPERIENCE * (npcDetailsOf(npc)?.combat?.experienceShare ?? 1));
    }
    queueHit(npc, {
        source: owner,
        damage,
        kind: damage > 0 ? 'hit' : 'miss',
        combatType: 'ranged',
        attackType: 'ranged',
        delay: LANDS_AFTER,
    });
};

/** One tick of a cannon at work: a shot the way it faces, if there is anything to shoot at, and on to the next eighth. */
const turn = (cannon: Cannon, facing: number): void => {
    const owner = activeWorld.findPlayer(cannon.owner);
    if (!owner || owner.instance !== activeWorld.globalInstance) {
        cannon.facing = null;
        return;
    }
    // It is only as it faces north again that it finds itself empty (Lost City 377)
    if (facing === 0 && ballsIn(owner) < 1) {
        cannon.facing = null;
        owner.sendMessage('Your cannon is out of ammo!');
        return;
    }
    const middle = middleOf(cannon);
    const about = activeWorld
        .findNearbyNpcs(middle, FARTHEST * 2 + 1)
        .filter(npc => npc.position.level === middle.level && isStruckBeside(owner, npc, 'other'))
        .map(npc => ({ npc, x: npc.position.x, y: npc.position.y }));
    const target = targetOf(middle, facing, about, ({ npc }) => hasLineOfSight(middle, npc.position))?.npc;
    // Where only two may fight, it says why it does not shoot: on film, over and over (TeQXQDaawO0, 24 July 2006, at 4:04 to 4:10)
    if (target && ballsIn(owner) > 0 && !isDying(owner) && mayAttackNpc(owner, target)) {
        void shoot(owner, cannon, target, facing);
        if (broken(owner, cannon, target)) {
            return;
        }
    }
    activeWorld.globalInstance.animateGameObject(cannon.object, turnSequence(facing));
    heard(cannon, SOUNDS.turn);
    cannon.facing = (facing + 1) % DIRECTION_COUNT;
};

/** The cannons' own clock, for as long as one stands anywhere. */
const keepTime = async (): Promise<void> => {
    const here = emplacements();
    if (here.keepingTime) {
        return;
    }
    here.keepingTime = true;
    try {
        while (here.cannons.size > 0) {
            await activeWorld.ticks(1);
            for (const cannon of [...here.cannons.values()]) {
                if (activeWorld.currentTick >= cannon.goneAt) {
                    takeAway(cannon);
                    activeWorld.findPlayer(cannon.owner)?.sendMessage('Your cannon has decayed.');
                } else if (cannon.facing !== null) {
                    turn(cannon, cannon.facing);
                }
            }
        }
    } finally {
        here.keepingTime = false;
    }
};
