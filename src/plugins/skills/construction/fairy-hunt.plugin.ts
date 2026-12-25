import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isFree } from '@plugins/combat/core/squares';
import { feelOf, tilesTo } from './fairy-hunt';
import { type Home, homeOf } from './home';
import { planeOf } from './owned-house';
import { endGame, offerPrize } from './prizes';
import { piecesOf } from './rooms';
import { watchHouses } from './visits';

/**
 * The fairy treasure hunt of a games room: "When summoned from her mushroom house, the fairy will hide somewhere in the house or its grounds. Each player is
 * given a magic stone ... The first player to use the stone while standing at the right place wins" (the game book). What she and the stone say, and when, is
 * recorded (OSRS, rsprox 2743, ticks 461 to 499 and 2487).
 *
 * UNVERIFIED (MF-158): that the stones come as she goes to hide, and are gone when she is found. A recording of two players at it would settle both.
 */
const HOUSES = [...piecesOf('games_room', 'game').find(({ key }) => key === 'treasure_hunt')!.objects, 13380];
const FAIRY = 'rs:treasure_fairy';
const STONE = 'rs:magic_stone:7677';
/** poh_fairy_appear */
const APPEARS = 946;
const HEARD = 5;
const DANCE = 866;
/** From when she is called to her first line, to her second, and till she is gone. */
const When = { SPEAKS: 2, GIVES: 7, HIDES: 11 };
const STANDS_TICKS = 10;

const ROOM_TILES = 8;
/** Beside the mushroom, and as near to it as there is room. */
const besideOf = (player: Player, { x, y, level }: Position): Position => {
    const near = Array.from({ length: 49 }, (_, i) => new Position(x - 2 + (i % 7), y - 2 + Math.floor(i / 7), level));
    const free = near.filter(tile => isFree(player, tile));
    return (
        free.sort((one, other) => one.distanceBetween(new Position(x, y, level)) - other.distanceBetween(new Position(x, y, level)))[0] ??
        player.position
    );
};

interface Hunt {
    hides?: Position;
    /** How far each was from her when they last felt their stone, or got it. */
    felt: Map<Player, number>;
    fairy?: Npc;
}
const hunts = new WeakMap<Home, Hunt>();

const players = (home: Home): Player[] => [...home.instance.players.values()];
const takeStones = (home: Home): void =>
    players(home).forEach(({ inventory }) => {
        for (let slot = inventory.findIndex(STONE); slot >= 0; slot = inventory.findIndex(STONE)) {
            inventory.set(slot, null);
        }
    });
const callOff = (home: Home): void => {
    const hunt = hunts.get(home);
    if (hunt) {
        hunts.delete(home);
        hunt.fairy?.despawn();
        takeStones(home);
        endGame(home, 'treasure_hunt');
    }
};
watchHouses({
    anew: owner => {
        const home = homeOf(owner);
        if (home) {
            callOff(home);
        }
    },
    ownerOut: callOff,
});

/** Any tile of the house and its gardens one can stand on. */
const hidingPlace = (player: Player, home: Home): Position | undefined => {
    const tiles = home.house.rooms.flatMap(room => {
        const { x, y } = home.cornerOf(room);
        return Array.from(
            { length: ROOM_TILES ** 2 },
            (_, i) => new Position(x + (i % ROOM_TILES), y + Math.floor(i / ROOM_TILES), planeOf(room)),
        );
    });
    const free = tiles.filter(tile => isFree(player, tile));
    return free[randomBetween(0, free.length - 1)];
};

const giveStone = (player: Player, { hides, felt }: Hunt): void => {
    if (!hides || player.inventory.has(STONE) || !player.giveItem(STONE)) {
        return;
    }
    felt.set(player, tilesTo(player.position, hides));
    player.sendMessage('You take a magic stone that can lead you to the treasure.');
};

const activate: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot summon the fairy while in building mode.');
        return;
    }
    const now = hunts.get(home);
    if (now) {
        giveStone(player, now);
        return;
    }
    const hunt: Hunt = { felt: new Map() };
    hunts.set(home, hunt);
    await offerPrize(player, home, 'treasure_hunt');
    const isOn = (): boolean => hunts.get(home) === hunt;
    const hides = hidingPlace(player, home);
    if (!isOn() || homeOf(player) !== home || !hides) {
        callOff(home);
        return;
    }
    const at = besideOf(player, new Position(object.x, object.y, object.level));
    const fairy = await activeWorld.spawnNpc(FAIRY, at, 'SOUTH', 0, home.instance, { respawn: false });
    hunt.fairy = fairy;
    activeWorld.playLocationSound(at, home.instance.instanceId, APPEARS, 1, HEARD);
    await schedule(When.SPEAKS);
    if (isOn()) {
        fairy.say('I will hide somewhere in the house.');
        await schedule(When.GIVES - When.SPEAKS);
    }
    if (isOn()) {
        hunt.hides = hides;
        fairy.say('These magic stones will guide you to me!');
        players(home).forEach(each => {
            if (home.roomOf(each.position) === home.roomOf(object)) {
                giveStone(each, hunt);
            }
        });
        await schedule(When.HIDES - When.GIVES);
    }
    if (isOn()) {
        fairy.despawn();
        hunt.fairy = undefined;
    }
};

const feel: itemInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    const hunt = home && hunts.get(home);
    if (!home || !hunt?.hides) {
        return;
    }
    const tiles = tilesTo(player.position, hunt.hides);
    if (tiles > 0) {
        player.sendMessage(feelOf(tiles, hunt.felt.get(player) ?? tiles));
        hunt.felt.set(player, tiles);
        return;
    }
    hunts.delete(home);
    hunt.fairy?.despawn();
    player.sendMessage("You've found the fairy!");
    player.playAnimation(DANCE);
    takeStones(home);
    endGame(home, 'treasure_hunt', player);
    const fairy = await activeWorld.spawnNpc(FAIRY, besideOf(player, player.position), 'SOUTH', 0, home.instance, { respawn: false });
    await schedule(1);
    fairy.say(`${player.displayName} has found me!`);
    await schedule(STANDS_TICKS);
    fairy.despawn();
};

export default {
    pluginId: 'rs:house_fairy_hunt',
    hooks: [
        { type: 'object_interaction', objectIds: HOUSES, options: 'activate', walkTo: true, handler: activate },
        { type: 'item_interaction', itemIds: STONE, widgets: widgets.inventory, options: 'feel', handler: feel },
    ],
} satisfies ContentPlugin;
