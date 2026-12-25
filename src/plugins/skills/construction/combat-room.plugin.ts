import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import { findItem } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { setFightGround } from '@plugins/combat/core/pvp-terms';
import { isFree } from '@plugins/combat/core/squares';
import { turnedOff } from '@plugins/minigames/duel-arena/rules';
import type { LandscapeObject } from '@runejs/filestore';
import { Glide, onObstacle, pDelay, tick, walkOver } from '../agility/obstacles';
import { type Home, homeOf } from './home';
import { type OwnedRoom, planeOf } from './owned-house';
import { PUGEL, RINGS, type RingKind, type Tile, across, around, isSame, nearestOf, objectsOf, ringIn } from './rings';
import { piecesOf } from './rooms';
import { type Stock, takeFrom } from './stock';
import { watchHouses } from './visits';

/**
 * The fights of a house's combat room. The loser is out of the ring, somewhere else in the room, with all they had (Jagex's manual, article 2566, 25
 * August 2006: "If you die you will respawn safely and retain all items"; the RuneScape wiki of 20 May 2009: "teleported out of it to another place in
 * the room").
 */
interface Fighter {
    home: Home;
    room: OwnedRoom;
    kind: RingKind;
    tiles: Tile[];
    hold: Hold;
}
const fighters = new WeakMap<Player, Fighter>();

const NAME = 'rs:house_combat_room';
/** On the others from when one is in, and gone as one is out (OSRS, rsprox 2530, 2770, 2772, 2773). */
const OPTION = 'Attack';

const HAND = equipmentIndex('main_hand');
const setPugel = (player: Player, held: boolean): void => {
    if (held) {
        player.equipment.set(HAND, { itemId: gameId(PUGEL), amount: 1 });
    } else if (player.equipment.items[HAND]?.itemId === gameId(PUGEL)) {
        player.equipment.remove(HAND);
    } else {
        return;
    }
    void player.equipmentEvent(gameId(PUGEL), held ? 'equip' : 'unequip', 'main_hand');
    player.equipmentChanged();
};

/** balance_beam_ready and balance_beam_walk, and no other way to go: neither sideways nor at a run. */
const ON_THE_BEAM = [3594, 3594, 3600, -1, -1, -1, -1];
const onBeam = (player: Player): void => {
    player.overrideStance(ON_THE_BEAM);
    setPugel(player, true);
};
const offBeam = (player: Player): void => {
    if (player.equipment.items[HAND]?.itemId === gameId(PUGEL)) {
        player.overrideStance(null);
        setPugel(player, false);
    }
};

const stepIn = (player: Player, fighter: Omit<Fighter, 'hold'>): void => {
    const hold = player.lock.hold('encounter', {
        bounds: around(fighter.tiles, planeOf(fighter.room)),
        message: "You can't teleport while in a combat ring.",
        logoutMessage: '',
    });
    fighters.set(player, { ...fighter, hold });
    player.showPlayerOption(OPTION, true);
};

const stepOut = (player: Player): void => {
    const fighter = fighters.get(player);
    if (!fighter) {
        return;
    }
    fighters.delete(player);
    fighter.hold.release();
    player.showPlayerOption(OPTION, false);
};
const leaves = (player: Player): void => {
    offBeam(player);
    stepOut(player);
};
watchHouses({ out: leaves, anew: leaves });

/** Why the player may not go in with what they have on. */
const refusal = (player: Player, kind: RingKind): string | undefined => {
    const { wears, onlyThat } = RINGS[kind];
    const worn = player.equipment.items.flatMap(item => (item ? [findItem(item.itemId)!] : []));
    if (!worn.every(wears)) {
        return onlyThat;
    }
    return kind === 'balance_beam' && !player.inventory.has(PUGEL)
        ? 'You must have a pugel stick to fight on the balance beam.'
        : undefined;
};

const isTaken = (home: Home, tile: Tile): boolean => [...home.instance.players.values()].some(({ position }) => isSame(position, tile));

const at = ({ x, y }: Tile, room: OwnedRoom): Position => new Position(x, y, planeOf(room));

const towards = (from: Tile, to: Tile): 0 | 1 | 2 | 3 => {
    if (to.x !== from.x) {
        return to.x > from.x ? Glide.EAST : Glide.WEST;
    }
    return to.y > from.y ? Glide.NORTH : Glide.SOUTH;
};

/** The player's part in the ring an object belongs to: what it is, and whether they are in it. */
const ringOf = (player: Player, tile: Tile & { level: number }) => {
    const home = homeOf(player);
    const room = home?.roomOf(tile);
    const ring = home && room && !home.building ? ringIn(home, room) : undefined;
    return ring && { home: home!, room: room!, ...ring };
};

/**
 * human_get_over_combatring_nogloves, and _redgloves and _bluegloves for one who has those on: a tile, the same in and out of all three rings (OSRS, rsprox
 * 2770 and 2772, 22 climbs; the blue gloves in none of them).
 */
const CLIMB_OVER = 3688;
const CLIMB_IN_GLOVES = new Map([
    [gameId('rs:boxing_gloves'), 3689],
    [gameId('rs:boxing_gloves:7673'), 3690],
]);
const OVER = { from: 30, to: 69, ticks: 2 };

const climbOver: objectInteractionActionHandler = async ({ player, object }) => {
    const ring = ringOf(player, object);
    if (!ring) {
        return;
    }
    const inside = fighters.has(player);
    const why = inside ? undefined : refusal(player, ring.kind);
    if (why) {
        player.sendMessage(why);
        return;
    }
    const to = at(inside ? object : nearestOf(ring.tiles, player.position), ring.room);
    await onObstacle(player, async () => {
        if (!player.interaction.movedSince(player.tickQueue.currentTick - 1)) {
            // A tick after the click from beside it, as it is a tick after the last step from elsewhere
            await tick();
        }
        stepOut(player);
        const climb = CLIMB_IN_GLOVES.get(player.equipment.items[HAND]?.itemId ?? -1) ?? CLIMB_OVER;
        player.playAnimation({ id: climb, delay: OVER.from });
        player.exactMove(to, OVER.to, towards(player.position, to), true, OVER.from);
        await pDelay(OVER.ticks - 1);
    });
    if (!inside && homeOf(player) === ring.home) {
        stepIn(player, ring);
    }
};

const walkThrough: objectInteractionActionHandler = async ({ player, object }) => {
    const ring = ringOf(player, object);
    if (!ring) {
        return;
    }
    const inside = fighters.has(player);
    const to = isSame(player.position, object) ? across(object) : object;
    if (!inside && isTaken(ring.home, to)) {
        // UNVERIFIED (MF-154): ours
        player.sendMessage('Somebody is standing there already.');
        return;
    }
    stepOut(player);
    await onObstacle(player, () => walkOver(player, to.x - player.position.x, to.y - player.position.y));
    if (!inside && homeOf(player) === ring.home) {
        // The two spots of a room are apart: each fighter is kept on their own
        stepIn(player, { ...ring, tiles: [{ x: to.x, y: to.y }] });
    }
};

/** balance_beam_getup, _jumpoff and _falloff, each with the client's cycles the body moves in, a tile (OSRS, rsprox 2530 and 2773). */
const GET_UP = { animation: 3599, from: 0, to: 37 };
const JUMP_OFF = { animation: 3598, from: 34, to: 46 };
const FALL_OFF = { animation: 3597, from: 6, to: 15 };
/** land_flat */
const LAND_FLAT = 2469;
/** jump */
const JUMP = 2461;
/** How long the pugel is still in one's hands after a fall. */
const LIES_TICKS = 2;

/** poh_balancebeam_middle, between its two ends. */
const MIDDLE = 13142;

/**
 * For one who is on the beam along to where they click, however far; for one who is not, to an end of it and up. The middle has its answer at once, without a step
 * (OSRS, rsprox 2773 ticks 6232 to 6247 and 4671).
 */
const standOn: objectInteractionActionHandler = ({ player, object, position }) => {
    const ring = ringOf(player, object);
    if (!ring) {
        return;
    }
    if (fighters.get(player)?.kind === 'balance_beam') {
        return alongBeam(player, ring.home, object);
    }
    if (object.objectId === MIDDLE) {
        player.sendMessage('You should get on the balance beam at one end.');
        return;
    }
    // The rail round it is in the way of a player who goes right up to it
    player.interact({ target: { kind: 'object', object, position }, approachRange: 1, run: () => climbOn(player, object) });
};

const climbOn = async (player: Player, object: LandscapeObject): Promise<void> => {
    const ring = ringOf(player, object);
    if (!ring) {
        return;
    }
    const { home, room, tiles } = ring;
    const why = refusal(player, ring.kind);
    if (why) {
        player.sendMessage(why);
        return;
    }
    const [end, next] = isSame(tiles[0], object) ? tiles : [...tiles].reverse();
    if (isTaken(home, end)) {
        // UNVERIFIED (MF-154): ours
        player.sendMessage('Somebody is standing there already.');
        return;
    }
    player.sendMessage('Climbing on to beam.');
    onBeam(player);
    await onObstacle(player, async () => {
        player.playAnimation(GET_UP.animation);
        player.exactMove(at(end, room), GET_UP.to, towards(end, next), true, GET_UP.from);
        await tick();
    });
    if (homeOf(player) === home) {
        stepIn(player, ring);
    }
};

/** Where each player on a beam is on their way to: a new click has them go there instead. */
const bound = new WeakMap<Player, Tile>();

/** A tile a tick, as far as nobody is in the way. */
const alongBeam = async (player: Player, home: Home, to: Tile): Promise<void> => {
    bound.set(player, to);
    while (bound.get(player) === to && !isSame(player.position, to) && fighters.get(player)?.kind === 'balance_beam') {
        const [dx, dy] = [Math.sign(to.x - player.position.x), Math.sign(to.y - player.position.y)];
        if (isTaken(home, { x: player.position.x + dx, y: player.position.y + dy })) {
            return;
        }
        await walkOver(player, dx, dy);
    }
};

/** Off the beam to a side of it where there is room, whichever way it lies. */
const down = (player: Player, { tiles, room }: Fighter, { animation, from, to }: typeof GET_UP): void => {
    const { x, y } = player.position;
    const [dx, dy] = tiles[0].x === tiles[1].x ? [1, 0] : [0, 1];
    const beside = [1, -1].map(way => at({ x: x + way * dx, y: y + way * dy }, room));
    const lands = beside.find(tile => isFree(player, tile)) ?? beside[0];
    stepOut(player);
    player.playAnimation(animation);
    player.exactMove(lands, to, towards(player.position, lands), true, from);
};

const heardFrom = ({ position, instance }: Player, sound: number): void =>
    activeWorld.playLocationSound(position, instance.instanceId, sound, 1, SOUND_REACH);

const getDown: objectInteractionActionHandler = async ({ player }) => {
    const fighter = fighters.get(player);
    if (fighter?.kind !== 'balance_beam') {
        return;
    }
    offBeam(player);
    await onObstacle(player, async () => {
        heardFrom(player, JUMP);
        down(player, fighter, JUMP_OFF);
        await tick();
    });
};

/**
 * A blow that lands may knock one off the beam, whatever hitpoints they have left: 2 of 78 did, and none of 226 that did nothing (OSRS, rsprox 2530 and
 * 2773, two pairs of players). They have lost, and nothing else.
 *
 * UNVERIFIED (MF-154): that it is as likely for everybody. "Fighting on the beam is a test of agility as well as combat" (the game book): so Agility should
 * tell, but by how much nobody has written, and two falls do not show. More recorded fights of players of known Agility would settle it.
 */
const KNOCKED_OFF = 2 / 78;
const struck: combatHitActionHandler = async ({ hit, source, target }) => {
    if (!isPlayer(target) || !source || !isPlayer(source) || hit.damage === 0 || isDying(target)) {
        return;
    }
    const fighter = fighters.get(target);
    if (fighter?.kind !== 'balance_beam' || fighters.get(source)?.room !== fighter.room || random() >= KNOCKED_OFF) {
        return;
    }
    source.interaction.cancel();
    heardFrom(target, LAND_FLAT);
    await onObstacle(target, async () => {
        down(target, fighter, FALL_OFF);
        await activeWorld.ticks(LIES_TICKS);
        offBeam(target);
    });
};

setFightGround(NAME, (player, other, means) => {
    const mine = fighters.get(player);
    const theirs = fighters.get(other);
    if (!mine && !theirs) {
        return undefined;
    }
    if (!mine || mine.room !== theirs?.room) {
        return { refusal: 'You can only attack your opponent!' };
    }
    return RINGS[mine.kind].means.includes(means) ? { allowed: true } : { refusal: turnedOff(means) };
});

setEquipRule(NAME, (player, item) => {
    const fighter = fighters.get(player);
    return fighter && !RINGS[fighter.kind].wears(item) ? [RINGS[fighter.kind].onlyPutsOn] : undefined;
});

/** How far off a fall is heard. */
const SOUND_REACH = 5;
const ROOM_TILES = 8;

/** Somewhere in the room that is not in the ring. */
const besideRing = (player: Player, { home, room }: Fighter): Position | undefined => {
    const corner = home.cornerOf(room);
    const { tiles } = ringIn(home, room)!;
    const free = Array.from({ length: ROOM_TILES ** 2 }, (_, i) =>
        at({ x: corner.x + (i % ROOM_TILES), y: corner.y + Math.floor(i / ROOM_TILES) }, room),
    ).filter(tile => !tiles.some(one => isSame(one, tile)) && isFree(player, tile));
    return free[Math.floor(Math.random() * free.length)];
};

const beaten: playerDeathRulesActionHandler = ({ player, rules }) => {
    const fighter = fighters.get(player);
    const beside = fighter && besideRing(player, fighter);
    if (beside) {
        rules.dropItems = false;
        rules.respawnAt = beside;
        rules.staysInArena = true;
        rules.says = '';
    }
};

/** The question and the names are recorded (OSRS, rsprox 2768). */
const RACK: Stock = [
    ['rs:boxing_gloves', 'Red boxing gloves'],
    ['rs:boxing_gloves:7673', 'Blue boxing gloves'],
    ['rs:wooden_sword', 'Wooden sword'],
    ['rs:wooden_shield:7676', 'Wooden shield'],
    [PUGEL, 'Pugel stick'],
];
/** How many of those each rack has. */
const HAS = [2, 4, 5];
const racks = new Map(piecesOf('combat_room', 'storage').map(({ objects }, place) => [objects[0], RACK.slice(0, HAS[place])]));

const search: objectInteractionActionHandler = ({ player, object }) =>
    takeFrom(player, racks.get(object.objectId)!, "You don't have any free inventory space.", 'What do you want to take?');

const ROPES = (['boxing_ring', 'fencing_ring', 'combat_ring'] as const).flatMap(objectsOf);
/** The magic barriers round the pedestals. */
const BARRIER = 'rs:object/13145';
const BEAM = objectsOf('balance_beam');

export default {
    pluginId: NAME,
    hooks: [
        { type: 'object_interaction', objectIds: ROPES, options: 'climb-over', walkTo: true, handler: climbOver },
        { type: 'object_interaction', objectIds: BARRIER, options: 'walk-through', walkTo: true, handler: walkThrough },
        { type: 'object_interaction', objectIds: BEAM, options: 'stand-on', walkTo: false, handler: standOn },
        { type: 'object_interaction', objectIds: BEAM, options: 'get-down', walkTo: false, handler: getDown },
        { type: 'object_interaction', objectIds: [...racks.keys()], options: 'search', walkTo: true, handler: search },
        // After the arena's own, which puts whoever dies in a house outside it
        { type: 'player_death_rules', priority: -10, handler: beaten },
        // After the respawn, which is at 10
        { type: 'player_death', handler: ({ player }) => leaves(player) },
        { type: 'combat_hit', targets: 'player', sources: 'player', handler: struck },
    ],
} satisfies ContentPlugin;
