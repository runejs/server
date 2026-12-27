import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { homeOf } from './home';
import { piecesOf } from './rooms';
import { type Stock, takeFrom } from './stock';

/**
 * A house's kitchen: food from the larder and crockery from the shelves, as much as one likes (what each has: Jagex's manual, article 2560, 28 August
 * 2006), a glass filled at the barrel, and a kettle on the stove. Its sinks give water and its stoves cook like any other
 * (data/config/water-sources.json, cooking.json).
 *
 * UNVERIFIED (MF-123): the names on the lists, and every line said, are 2009scape's; which teapot and cup each shelf has are the OSRS wiki's and
 * 2009scape's; the ten seconds the kettle takes, 2009scape's. A film of 2006-07 of tea being made would settle them.
 */
const LARDER: Stock = [
    ['rs:tea_leaves', 'Tea Leaves'],
    ['rs:bucket_of_milk', 'Bucket of Milk'],
    ['rs:egg', 'Eggs'],
    ['rs:pot_of_flour', 'Pot of Flour'],
    ['rs:potato', 'Potatoes'],
    ['rs:garlic', 'Garlic'],
    ['rs:onion', 'Onions'],
    ['rs:cheese', 'Cheese'],
];
/** How many of those each larder has. */
const LARDERS = [2, 4, 8];

const CLAY: Stock = [
    ['rs:teapot', 'Teapot'],
    ['rs:empty_cup:7728', 'Cup'],
];
const PORCELAIN: Stock = [
    ['rs:teapot:7714', 'Teapot'],
    ['rs:porcelain_cup:7732', 'Porcelain cup'],
];
const TRIMMED: Stock = [
    ['rs:teapot:7726', 'Teapot'],
    ['rs:porcelain_cup:7735', 'Porcelain cup'],
];
const KITCHENWARE: Stock = [
    ['rs:beer_glass:7742', 'Beer glass'],
    ['rs:cake_tin', 'Cake tin'],
    ['rs:bowl', 'Bowl'],
    ['rs:pie_dish', 'Pie dish'],
    ['rs:pot', 'Pot'],
    ['rs:chef_s_hat', "Chef's Hat"],
];
/** The tea things of each set of shelves, and how much of the rest it has. */
const SHELVES: [tea: Stock, more: number][] = [
    [CLAY, 0],
    [CLAY, 1],
    [PORCELAIN, 2],
    [CLAY, 3],
    [PORCELAIN, 4],
    [PORCELAIN, 5],
    [TRIMMED, 6],
];

const stocks = new Map<number, { stock: Stock; from: string }>([
    ...piecesOf('kitchen', 'larder').map(
        ({ objects }, place) => [objects[0], { stock: LARDER.slice(0, LARDERS[place]), from: 'larder' }] as const,
    ),
    ...piecesOf('kitchen', 'shelves').flatMap(({ objects }, place) => {
        const [tea, more] = SHELVES[place];
        const stock: Stock = [['rs:kettle', 'Kettle'], ...tea, ...KITCHENWARE.slice(0, more)];
        return objects.map(object => [object, { stock, from: 'shelf' }] as const);
    }),
]);

/** poh_larder_examine and pick, with each thing taken (OSRS, rsprox 75 ticks 21373 to 21379, 21 of them); nothing is named for the shelves. */
const outOfLarder = (player: Player, item: string): void => {
    player.playAnimation(3659);
    player.playSound('rs:sound/pick');
    // Said with each of those 21; of the larder's other things nobody has recorded a line
    if (item === 'rs:pot_of_flour') {
        player.sendMessage('You take some flour.');
    }
};

const search: objectInteractionActionHandler = ({ player, object }) => {
    const { stock, from } = stocks.get(object.objectId)!;
    const taken = from === 'larder' ? (item: string) => outOfLarder(player, item) : undefined;
    return takeFrom(player, stock, `You need at least one free inventory space to take from the ${from}.`, undefined, taken);
};

/** What each barrel gives, in its own glass, and what it is called as it is poured (OSRS, rsprox 264, all six). */
const BARRELS: [drink: string, called: string][] = [
    ['rs:beer:7740', 'beer'],
    ['rs:cider:7752', 'cider'],
    ['rs:asgarnian_ale:7744', 'Asgarnian Ale'],
    ['rs:greenmans_ale', "Greenman's Ale"],
    ['rs:dragon_bitter:7748', 'Dragon Bitter'],
    ['rs:chef_s_delight', "Chef's Delight"],
];
const barrels = new Map(piecesOf('kitchen', 'barrel').map(({ objects }, place) => [objects[0], BARRELS[place]]));
const GLASS = 'rs:beer_glass:7742';

/** poh_barrel_use1 with the empty glass, then poh_barrel_use2 with each drink in it; Chef's Delight has none of its own, and goes by the beer's. */
const HOLD_GLASS = 3660;
const GLASS_FULL: Record<string, number> = {
    'rs:cider:7752': 3666,
    'rs:asgarnian_ale:7744': 3662,
    'rs:greenmans_ale': 3663,
    'rs:dragon_bitter:7748': 3664,
};
const BEER_FULL = 3661;
const FILL_TICKS = 2;

const fillGlass: itemOnObjectActionHandler = async ({ player, object }) => {
    const [drink, called] = barrels.get(object.objectId)!;
    if (player.delayManager.isDelayed()) {
        return;
    }
    player.playAnimation(HOLD_GLASS);
    player.playSound('rs:sound/tap_fill');
    try {
        await player.delayManager.scriptDelay(FILL_TICKS - 1);
    } catch {
        return;
    }
    const slot = player.inventory.findIndex(gameId(GLASS));
    if (slot < 0) {
        return;
    }
    player.playAnimation(GLASS_FULL[drink] ?? BEER_FULL);
    player.inventory.set(slot, { itemId: gameId(drink), amount: 1 });
    player.sendMessage(`You fill the glass with ${called}.`);
};

/** The stoves a kettle goes on, and as they are with one on them: poh_stove_2 to 7, and poh_stove_2_kettle and so on. The plain firepit has no place for it. */
const KETTLE_ON = new Map([
    [13529, 13530],
    [13531, 13532],
    [13533, 13535],
    [13536, 13538],
    [13539, 13540],
    [13542, 13543],
]);
const FULL_KETTLE = 'rs:full_kettle';
const HOT_KETTLE = 'rs:hot_kettle';
/** Ten seconds. */
const BOIL_TICKS = 17;

/** The kettles on a stove, by the stove as it stands with it: whose it is, and whether it has boiled. */
const kettles = new WeakMap<LandscapeObject, { owner: Player; stove: LandscapeObject; boiled: boolean }>();

const putOn: itemOnObjectActionHandler = async ({ player, object }) => {
    const { instance } = player;
    // Not while building: the stove may be taken out at any moment
    if (!homeOf(player) || homeOf(player)!.building || !player.inventory.has(gameId(FULL_KETTLE))) {
        return;
    }
    player.removeFirstItem(gameId(FULL_KETTLE));
    const withKettle = { ...object, objectId: KETTLE_ON.get(object.objectId)! };
    const kettle = { owner: player, stove: object, boiled: false };
    kettles.set(withKettle, kettle);
    instance.despawnGameObject(object);
    instance.spawnGameObject(withKettle);
    player.sendMessage('You place the kettle over the fire.');
    await schedule(BOIL_TICKS);
    kettle.boiled = true;
    if (player.instance === instance && kettles.has(withKettle)) {
        player.sendMessage('The kettle boils.');
        // UNVERIFIED (HS-18): poh_boil, by Jagex's name alone: nothing else in a house boils. A recording of a kettle on a stove would settle it.
        player.playSound('rs:sound/poh_boil');
    }
};

const takeOff: objectInteractionActionHandler = ({ player, object }) => {
    const kettle = kettles.get(object);
    if (!kettle) {
        return;
    }
    if (kettle.owner !== player) {
        player.sendMessage('This is not your kettle.');
        return;
    }
    if (!kettle.boiled) {
        player.sendMessage('The kettle has not boiled yet.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage('You do not have space to do that.');
        return;
    }
    kettles.delete(object);
    player.giveItem(HOT_KETTLE);
    player.instance.despawnGameObject(object);
    player.instance.spawnGameObject(kettle.stove);
};

export default {
    pluginId: 'rs:house_kitchen',
    hooks: [
        { type: 'object_interaction', objectIds: [...stocks.keys()], options: 'search', walkTo: true, handler: search },
        { type: 'item_on_object', objectIds: [...barrels.keys()], itemIds: GLASS, walkTo: true, handler: fillGlass },
        { type: 'item_on_object', objectIds: [...KETTLE_ON.keys()], itemIds: FULL_KETTLE, walkTo: true, handler: putOn },
        { type: 'object_interaction', objectIds: [...KETTLE_ON.values()], options: 'take-kettle', walkTo: true, handler: takeOff },
    ],
} satisfies ContentPlugin;
