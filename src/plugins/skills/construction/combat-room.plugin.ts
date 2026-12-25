import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import { findItem } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setFall } from '@plugins/combat/core/death';
import { setFightGround } from '@plugins/combat/core/pvp';
import { isFree } from '@plugins/combat/core/squares';
import { wieldedWeapon } from '@plugins/combat/core/weapons';
import { Glide, onObstacle, pDelay, walkOver } from '../agility/obstacles';
import { type Home, homeOf } from './home';
import type { OwnedRoom } from './owned-house';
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
/** UNVERIFIED (MF-154): that it is Attack and not a duellist's Fight. */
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

const stepIn = (player: Player, fighter: Omit<Fighter, 'hold'>): void => {
    // UNVERIFIED (MF-154): the words. That nobody teleports out of a combat ring is the OSRS wiki's
    const hold = player.lock.hold('encounter', {
        bounds: around(fighter.tiles, fighter.room.level),
        message: "You can't teleport out of here while you are in the ring.",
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
    if (fighter.kind === 'balance_beam') {
        setPugel(player, false);
    }
};
watchHouses({ out: stepOut, anew: stepOut });

/** Why the player may not go in with what they have on. */
const refusal = (player: Player, kind: RingKind): string | undefined => {
    const { wears, onlyThat } = RINGS[kind];
    const worn = player.equipment.items.flatMap(item => (item ? [findItem(item.itemId)!] : []));
    if (!worn.every(wears)) {
        return onlyThat;
    }
    return kind === 'balance_beam' && !player.inventory.has(PUGEL) ? 'You need a pugel to fight on the balance beam.' : undefined;
};

const isTaken = (home: Home, tile: Tile): boolean => [...home.instance.players.values()].some(({ position }) => isSame(position, tile));

const at = ({ x, y }: Tile, { level }: OwnedRoom): Position => new Position(x, y, level);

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

// UNVERIFIED (MF-154): the look and pace of it are those of the lumber yard's fence (CW-30). A film of 2006-07 of anyone going into a ring would settle it.
const CLIMB_OVER = 839;
const OVER_CYCLES = 60;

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
    stepOut(player);
    await onObstacle(player, async () => {
        player.playAnimation(CLIMB_OVER);
        player.exactMove(to, OVER_CYCLES, towards(player.position, to), true);
        await pDelay(1);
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

/** balance_beam_getup and balance_beam_jumpoff, and how long they last. */
const GET_UP = { animation: 3599, cycles: 52, delay: 1 };
const JUMP_OFF = { animation: 3598, cycles: 66, delay: 1 };
const FALL_OFF = 3597;

/**
 * Up on the end of the beam that is nearer, or the other if somebody has that side, and along it to meet them in the middle: nobody can walk on it by
 * themselves.
 *
 * UNVERIFIED (MF-154): that they are brought to the middle. "Climb up onto an end of the balance beam, and try to whack your opponent down!" (Jagex) and
 * its walk, balance_beam_walk, are all there is. A film of two on a beam would settle it.
 */
const standOn: objectInteractionActionHandler = async ({ player, object }) => {
    const ring = ringOf(player, object);
    if (!ring || fighters.has(player)) {
        return;
    }
    const { home, room, tiles } = ring;
    const why = refusal(player, ring.kind);
    if (why) {
        player.sendMessage(why);
        return;
    }
    const sides = [tiles.slice(0, 2), tiles.slice(2).reverse()].filter(side => !side.some(tile => isTaken(home, tile)));
    if (sides.length === 0) {
        player.sendMessage('There is no more room on the balance beam.');
        return;
    }
    const end = nearestOf(
        sides.map(([first]) => first),
        player.position,
    );
    const middle = sides.find(([first]) => first === end)![1];
    stepIn(player, ring);
    setPugel(player, true);
    await onObstacle(player, async () => {
        player.playAnimation(GET_UP.animation);
        player.exactMove(at(end, room), GET_UP.cycles, towards(end, middle), true);
        await pDelay(GET_UP.delay);
        if (homeOf(player) === home) {
            await walkOver(player, middle.x - end.x, middle.y - end.y);
        }
    });
};

const getDown: objectInteractionActionHandler = async ({ player }) => {
    const fighter = fighters.get(player);
    if (fighter?.kind !== 'balance_beam') {
        return;
    }
    const { tiles, room } = fighter;
    // To either side of it, whichever way it lies
    const { x, y } = player.position;
    const sideways = tiles[0].x === tiles[1].x ? [1, 0] : [0, 1];
    const beside = [1, -1].map(way => at({ x: x + way * sideways[0], y: y + way * sideways[1] }, room));
    const to = beside.find(tile => isFree(player, tile)) ?? beside[0];
    stepOut(player);
    await onObstacle(player, async () => {
        player.playAnimation(JUMP_OFF.animation);
        player.exactMove(to, JUMP_OFF.cycles, towards(player.position, to), true);
        await pDelay(JUMP_OFF.delay);
    });
};

setFightGround(NAME, (player, other, means) => {
    const mine = fighters.get(player);
    const theirs = fighters.get(other);
    if (!mine && !theirs) {
        return undefined;
    }
    if (!mine || mine.room !== theirs?.room) {
        return { refusal: 'You can only fight somebody who is in the ring with you.' };
    }
    const { means: allowed, onlyThose } = RINGS[mine.kind];
    const unarmed = mine.kind === 'balance_beam' && wieldedWeapon(player)?.key !== PUGEL;
    return allowed.includes(means) && !unarmed ? { allowed: true } : { refusal: onlyThose };
});

setEquipRule(NAME, (player, item) => {
    const fighter = fighters.get(player);
    return fighter && !RINGS[fighter.kind].wears(item) ? [RINGS[fighter.kind].onlyThat] : undefined;
});

/**
 * One is beaten when the last of their hitpoints is gone, on the beam as in the rings.
 *
 * UNVERIFIED (MF-154): that nobody falls off the beam sooner. "The first person to fall off the balance beam is considered the loser" (the OSRS wiki),
 * and of what makes them fall nothing is written. A film of two on a beam to the end would settle it.
 */
setFall(NAME, player => (fighters.get(player)?.kind === 'balance_beam' ? FALL_OFF : undefined));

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
    }
};

/** UNVERIFIED (MF-154): what the list calls them. A film of 2006-07 of a rack being searched would settle it. */
const RACK: Stock = [
    ['rs:boxing_gloves', 'Red boxing gloves'],
    ['rs:boxing_gloves:7673', 'Blue boxing gloves'],
    ['rs:wooden_sword', 'Wooden sword'],
    ['rs:wooden_shield:7676', 'Wooden shield'],
    [PUGEL, 'Pugel'],
];
/** How many of those each rack has. */
const HAS = [2, 4, 5];
const racks = new Map(piecesOf('combat_room', 'storage').map(({ objects }, place) => [objects[0], RACK.slice(0, HAS[place])]));

const search: objectInteractionActionHandler = ({ player, object }) =>
    takeFrom(player, racks.get(object.objectId)!, 'You need at least one free inventory space to take from the rack.');

const ROPES = (['boxing_ring', 'fencing_ring', 'combat_ring'] as const).flatMap(objectsOf);
/** The magic barriers round the pedestals. */
const BARRIER = 13145;
const BEAM = objectsOf('balance_beam');

export default {
    pluginId: NAME,
    hooks: [
        { type: 'object_interaction', objectIds: ROPES, options: 'climb-over', walkTo: true, handler: climbOver },
        { type: 'object_interaction', objectIds: BARRIER, options: 'walk-through', walkTo: true, handler: walkThrough },
        // The rail round it is in the way of a player who goes right up to it
        { type: 'object_interaction', objectIds: BEAM, options: 'stand-on', walkTo: true, approachRange: 1, handler: standOn },
        { type: 'object_interaction', objectIds: BEAM, options: 'get-down', walkTo: false, handler: getDown },
        { type: 'object_interaction', objectIds: [...racks.keys()], options: 'search', walkTo: true, handler: search },
        // After the arena's own, which puts whoever dies in a house outside it
        { type: 'player_death_rules', priority: -10, handler: beaten },
        // After the respawn, which is at 10
        { type: 'player_death', handler: ({ player }) => stepOut(player) },
    ],
} satisfies ContentPlugin;
