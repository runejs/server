import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { canLightFireAt, stepOffTheLogs } from '@plugins/skills/firemaking/light-fire';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Mithril seeds (Lost City 377's mithril_seeds.rs2): flowers grow at the player's feet, wherever a fire could be lit, the player
 * steps off them and may pick them. How often each kind comes is the OSRS wiki's table, black and white being Mod Ash's.
 */
const SEEDS = 'rs:mithril_seeds';
const FLOWERS: { object: number; item: string; weight: number }[] = [
    { object: 2986, item: 'rs:flowers:2472', weight: 150 },
    { object: 2981, item: 'rs:flowers:2462', weight: 150 },
    { object: 2982, item: 'rs:flowers:2464', weight: 150 },
    { object: 2983, item: 'rs:flowers:2466', weight: 150 },
    { object: 2985, item: 'rs:flowers:2470', weight: 150 },
    { object: 2984, item: 'rs:flowers:2468', weight: 148 },
    { object: 2980, item: 'rs:flowers', weight: 100 },
    { object: 2988, item: 'rs:flowers:2476', weight: 2 },
    { object: 2987, item: 'rs:flowers:2474', weight: 1 },
];
const TOTAL = FLOWERS.reduce((sum, { weight }) => sum + weight, 0);
/** The shape of an object in the middle of its tile. */
const CENTREPIECE = 10;
const STAND_TICKS = standsFor(500);
const PICK_ANIMATION = 827;
/** Seers' Village's party room, on both its floors. */
const PARTY_ROOM: Area[] = [0, 1].map(level => ({ x: 2729, y: 3460, w: 18, h: 17, level }));

const randomFlowers = (): (typeof FLOWERS)[number] => {
    let roll = randomBetween(1, TOTAL);
    return FLOWERS.find(({ weight }) => (roll -= weight) <= 0) ?? FLOWERS[0];
};

const plant = async (player: Player, slot: number): Promise<void> => {
    const { instance } = player;
    const tile = player.position.copy();
    if (!canLightFireAt(player, tile)) {
        player.sendMessage("You can't plant your flowers here.");
        return;
    }
    if (PARTY_ROOM.some(room => areaContains(room, tile))) {
        player.sendMessage("Party Pete won't be happy if you plant your flowers here.");
        return;
    }
    const seeds = player.inventory.items[slot];
    if (seeds?.itemId !== gameId(SEEDS)) {
        return;
    }
    player.sendMessage('You open the small mithril case.');
    player.sendMessage('You drop a seed by your feet.');
    player.inventory.set(slot, seeds.amount > 1 ? { itemId: seeds.itemId, amount: seeds.amount - 1 } : null);

    const { object: objectId, item } = randomFlowers();
    const flowers = { objectId, x: tile.x, y: tile.y, level: tile.level, type: CENTREPIECE, orientation: 0 } as LandscapeObject;
    let standing = true;
    const clear = () => {
        if (standing) {
            standing = false;
            instance.despawnGameObject(flowers);
        }
    };
    instance.spawnGameObject(flowers);
    void schedule(STAND_TICKS).then(clear);
    stepOffTheLogs(player);
    await player.delayManager.scriptDelay(0);
    player.face(new Position(tile.x, tile.y, tile.level), false);

    let pick = false;
    await dialogue([player], [options => [`Pick the flowers.`, [execute(() => (pick = true))], `Leave the flowers.`, []]]);
    if (!pick || !standing) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage('You have no free space in your pack.');
        return;
    }
    player.playAnimation(PICK_ANIMATION);
    player.giveItem(gameId(item));
    clear();
};

const plantSeed: itemInteractionActionHandler = ({ player, itemSlot }) => plant(player, itemSlot);

const plugin: ContentPlugin = {
    pluginId: 'rs:mithril_seeds',
    hooks: [{ type: 'item_interaction', widgets: widgets.inventory, itemIds: SEEDS, options: 'plant', handler: plantSeed }],
};

export default plugin;
