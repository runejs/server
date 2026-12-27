import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, findObject, itemFamilies } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { openFurnitureMenu } from './furniture-menu';
import { type Home, homeOf } from './home';
import { hasMaterials, hindrance, takeMaterials } from './materials';
import { hammerNail } from './nails';
import { type Piece, type Spot, piecesOf, rooms } from './rooms';
import { sitOn } from './seats.plugin';
import { type Stock, takeFrom } from './stock';

/**
 * A house's workshop (Jagex's manual, article 2562, 2 November 2006): furniture made at the bench to be put up elsewhere, clockwork, tools for the
 * taking, and old things mended. The work at a bench is recorded (OSRS, cap91 ticks 22552 to 22559): onto the stool, the work from the next tick, its
 * experience two ticks after that, and one more until the player sits still. The heraldry comes with the family's crest.
 */

/** human_use_workbench_stool_1 and _2, and chair_sit_ready_stool_1 and _2: by the stool, a plain one or an oak one. */
const STOOLS = new Map([
    [13719, { work: 4109, sit: 4107 }],
    [13720, { work: 4110, sit: 4108 }],
]);
const NORTH_EAST_SOUTH_WEST = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
] as const;
/** From the work's beginning to what comes of it, and until the hands are free again. */
const WORK_TICKS = 2;

/** The stool before a bench, and which way one looks from it. */
const stoolOf = (
    home: Home,
    bench: LandscapeObject,
): { seat: Position; facing: 0 | 1 | 2 | 3; look: { work: number; sit: number } } | null => {
    const spot = home.spotAt(bench);
    const room = home.roomOf(bench);
    const hotspots = room && spot ? home.hotspotsIn(room).filter(({ objectId }) => spot.hotspots.includes(objectId)) : [];
    const stool = hotspots.find(({ objectId }) => objectId === spot!.hotspots[1]);
    const piece = spot?.pieces.find(({ objects }) => objects[0] === bench.objectId);
    if (!stool || !piece) {
        return null;
    }
    // The bench is longer than its stool, which is before one of its tiles
    const { sizeX, sizeY } = findObject(bench.objectId)?.rendering ?? {};
    const [width, depth] = bench.orientation & 1 ? [sizeY || 1, sizeX || 1] : [sizeX || 1, sizeY || 1];
    const facing = NORTH_EAST_SOUTH_WEST.findIndex(([dx, dy]) => {
        const [x, y] = [stool.x + dx, stool.y + dy];
        return x >= bench.x && y >= bench.y && x < bench.x + width && y < bench.y + depth;
    });
    return {
        seat: new Position(stool.x, stool.y, stool.level),
        facing: Math.max(facing, 0) as 0 | 1 | 2 | 3,
        look: STOOLS.get(piece.objects[1])!,
    };
};

/** Has the player make something at a bench: `finish` runs once it is done, and says whether it was; they stay on the stool. */
const workAt = async (player: Player, home: Home, bench: LandscapeObject, finish: () => void): Promise<boolean> => {
    const place = stoolOf(home, bench);
    if (!place || !(await sitOn(player, place.seat, place.facing))) {
        return false;
    }
    player.playAnimation(place.look.work);
    try {
        await player.delayManager.scriptDelay(WORK_TICKS - 1);
    } catch {
        return false;
    }
    if (homeOf(player) !== home) {
        return false;
    }
    finish();
    await player.delayManager.scriptDelay(0).catch(() => undefined);
    if (player.position.equals(place.seat)) {
        player.playAnimation(place.look.sit);
    }
    return true;
};

/** The workbench's screen (397): for each kind, in the order of its labels, a button and its picture, which the client sends as one too. */
const BENCH_SCREEN = 397;
const FIRST_KIND = 111;
const PICTURES = [72, 71, 73, 74, 75, 76, 77, 78, 79, 80, 81, 86, 82, 83, 84, 85];
const KINDS: { buttons: number[]; offer: Pick<Spot, 'way' | 'pieces'> }[] = (
    [
        ['parlour', 'chair_1'],
        ['parlour', 'bookcase'],
        ['kitchen', 'barrel'],
        ['kitchen', 'table'],
        ['dining_room', 'table'],
        ['dining_room', 'bench_1'],
        ['bedroom', 'bed'],
        ['bedroom', 'dresser'],
        ['bedroom', 'wardrobe'],
        ['bedroom', 'clock'],
        ['costume_room', 'cape_rack'],
        ['costume_room', 'magic_wardrobe'],
        ['costume_room', 'armour_case'],
        ['costume_room', 'treasure_chest'],
        ['costume_room', 'fancy_dress_box'],
        ['costume_room', 'toy_box'],
    ] as const
).map(([room, spot], kind) => ({
    buttons: [FIRST_KIND + kind, PICTURES[kind]],
    offer: rooms.get(room)!.spots.find(({ key }) => key === spot)!,
}));
/** "Up to level 20 Construction", 40, 60, 80, and everything. */
const workbenches = new Map(piecesOf('workshop', 'workbench').map(({ objects }, place) => [objects[0], place < 4 ? 20 * (place + 1) : 99]));

/** The bench each player has the screen open at. */
const benches = new WeakMap<Player, LandscapeObject>();

const openBench: objectInteractionActionHandler = ({ player, object }) => {
    if (homeOf(player)) {
        benches.set(player, object);
        player.interfaceState.openWidget(BENCH_SCREEN, { slot: 'screen' });
    }
};

/**
 * Nails go in at the bench as anywhere, and bend as often; all in one go, as no nail is seen.
 *
 * UNVERIFIED (MF-131): that; and that the making takes what the clockmaker's bench is recorded to. A film of 2006-07 of a flatpack made would settle it.
 */
const spendNails = (player: Player, nails: number): boolean => {
    for (let left = nails; left > 0; ) {
        const nail = hammerNail(player);
        if (!nail) {
            return false;
        }
        left -= nail === 'used' ? 1 : 0;
    }
    return true;
};

const makeFlatpack = async (player: Player, bench: LandscapeObject, offer: Pick<Spot, 'way' | 'pieces'>, piece: Piece): Promise<void> => {
    const home = homeOf(player);
    if (!home || player.delayManager.isDelayed()) {
        return;
    }
    if (piece.level > workbenches.get(bench.objectId)!) {
        // UNVERIFIED (MF-131): 2009scape's words, which it marks as a guess
        player.sendMessage('You cannot make this with this workbench.');
        return;
    }
    const why = hindrance(player, offer, piece);
    if (why) {
        player.sendMessage(why);
        return;
    }
    await workAt(player, home, bench, () => {
        if (!hasMaterials(player, piece)) {
            return;
        }
        if (!spendNails(player, piece.nails ?? 0)) {
            player.sendMessage("You don't have the right materials.");
            return;
        }
        // The materials for the pack and the experience: one step
        takeMaterials(player, offer, piece);
        giveOrDrop(player, { itemId: gameId(piece.flatpack!), amount: 1 });
        player.skills.addExp('construction', piece.xp);
    });
};

const chooseKind: buttonActionHandler = ({ player, buttonId }) => {
    const bench = benches.get(player);
    const kind = KINDS.find(({ buttons }) => buttons.includes(buttonId));
    if (!bench || !kind || !player.interfaceState.widgetOpen('screen', BENCH_SCREEN)) {
        return;
    }
    const most = workbenches.get(bench.objectId)!;
    openFurnitureMenu(
        player,
        kind.offer,
        piece => piece.level <= most && hindrance(player, kind.offer, piece) === null,
        piece => makeFlatpack(player, bench, kind.offer, piece),
    );
};

/**
 * What is made at the clockmaker's bench, with its Crafting level, and what each bench has: the manual's. The toy horsey's level and experience, and
 * that of the clockwork, are the OSRS wiki's too. The watch and the sextant wait for the treasure trails, whose people teach the making of them.
 */
interface Clockwork {
    item: string;
    called: string;
    level: number;
    xp: number;
    materials: string[];
}
const PLANK = 'rs:plank';
const MECHANISM = 'rs:clockwork';
const TOY = [MECHANISM, PLANK];
/** OSRS, rsprox 2598 tick 2841. */
const TOY_NEEDS = 'To make that you need a wood plank and a clockwork mechanism.';
const HORSEY: Clockwork = { item: 'rs:toy_horsey', called: 'Toy Horsey', level: 10, xp: 15, materials: [PLANK] };
const CLOCKWORK: Clockwork = { item: MECHANISM, called: 'Clockwork Mechanism', level: 8, xp: 15, materials: ['rs:steel_bar'] };
const SOLDIER: Clockwork = { item: 'rs:toy_soldier', called: 'Clockwork Soldier', level: 13, xp: 30, materials: TOY };
const DOLL: Clockwork = { item: 'rs:toy_doll', called: 'Clockwork Doll', level: 18, xp: 30, materials: TOY };
const MOUSE: Clockwork = { item: 'rs:toy_mouse', called: 'Clockwork Mouse', level: 33, xp: 30, materials: TOY };
const CAT: Clockwork = { item: 'rs:toy_cat', called: 'Clockwork Cat', level: 85, xp: 30, materials: TOY };
/** By the bench: what it offers, and the toys behind "Clockwork Devices". */
const TABLES: { plain: Clockwork[]; toys: Clockwork[] }[] = [
    { plain: [HORSEY], toys: [] },
    { plain: [HORSEY, CLOCKWORK], toys: [] },
    { plain: [HORSEY, CLOCKWORK], toys: [SOLDIER, DOLL] },
    { plain: [HORSEY, CLOCKWORK], toys: [SOLDIER, DOLL, MOUSE, CAT] },
];
const tables = new Map(piecesOf('workshop', 'clockmaking').map(({ objects }, place) => [objects[0], TABLES[place]]));

const makeClockwork: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    const { plain, toys } = tables.get(object.objectId)!;
    if (!home) {
        return;
    }
    let wanted: Clockwork | null = null;
    let devices = false;
    const row = (one: Clockwork): [string, DialogueTree] => [one.called, [execute(() => (wanted = one))]];
    await dialogue(
        [player],
        [
            options => [
                ...plain.flatMap(row),
                ...(toys.length ? ['Clockwork Devices', [execute(() => (devices = true))]] : []),
                ...(plain.length < 2 ? ['Never mind', []] : []),
            ],
        ],
    );
    if (devices) {
        await dialogue([player], [options => toys.flatMap(row)]);
    }
    const make = wanted as Clockwork | null;
    if (!make || homeOf(player) !== home || player.delayManager.isDelayed()) {
        return;
    }
    // UNVERIFIED (MF-132): the labels and the other refusals are 2009scape's. A film of 2006-07 of the bench used would settle them.
    if (!player.skills.hasLevel('crafting', make.level)) {
        await dialogue([player], [text => `You need level ${make.level} crafting to make that.`]);
        return;
    }
    const missing = make.materials.find(key => !player.inventory.has(gameId(key)));
    if (missing) {
        const isToy = make.materials === TOY;
        await dialogue([player], [text => (isToy ? TOY_NEEDS : `You need a ${findItem(missing)!.name} to make that!`)]);
        return;
    }
    await workAt(player, home, object, () => {
        if (make.materials.every(key => player.inventory.has(gameId(key)))) {
            make.materials.forEach(key => takeItems(player, gameId(key), 1));
            giveOrDrop(player, { itemId: gameId(make.item), amount: 1 });
            player.skills.addExp('crafting', make.xp);
        }
    });
};

/** What each tool store has (the manual). */
const TOOLS: Stock[] = [
    [
        ['rs:saw', 'Saw'],
        ['rs:chisel', 'Chisel'],
        ['rs:hammer', 'Hammer'],
        ['rs:shears', 'Shears'],
    ],
    [
        ['rs:bucket', 'Bucket'],
        ['rs:spade', 'Spade'],
        ['rs:tinderbox', 'Tinderbox'],
    ],
    [
        ['rs:brown_apron', 'Brown apron'],
        ['rs:glassblowing_pipe', 'Glassblowing pipe'],
        ['rs:needle', 'Needle'],
    ],
    [
        ['rs:amulet_mould', 'Amulet mould'],
        ['rs:necklace_mould', 'Necklace mould'],
        ['rs:ring_mould', 'Ring mould'],
        ['rs:holy_mould', 'Holy mould'],
        ['rs:tiara_mould', 'Tiara mould'],
    ],
    [
        ['rs:rake', 'Rake'],
        ['rs:spade', 'Spade'],
        ['rs:trowel', 'Trowel'],
        ['rs:seed_dibber', 'Seed dibber'],
        ['rs:watering_can', 'Watering can'],
    ],
];
const toolStores = new Map(piecesOf('workshop', 'tools_1').map(({ objects }, place) => [objects[0], TOOLS[place]]));
const takeTool: objectInteractionActionHandler = ({ player, object }) =>
    // UNVERIFIED (MF-132): the title and the refusal are 2009scape's
    takeFrom(player, toolStores.get(object.objectId)!, 'You have no space in your inventory.', 'Select a Tool');

/**
 * What an old thing turns out to be once it is mended, out of a hundred, if it does not break: the OSRS wiki's, from Jagex.
 *
 * UNVERIFIED (MF-132): that the odds were these in 2006, and every word said. Many mended on film of 2006-07 would settle them.
 */
interface Mending {
    skill: SkillName;
    xp: number;
    /** The odds that it holds, of 256, at level 1 and at 99. */
    low: number;
    high: number;
    finds: [weight: number, item: string][];
    /** The first of the three benches that will do. */
    bench: number;
}
/** The five metals' share of a hundred. */
const inMetals = (...parts: string[]): [number, string][] =>
    (
        [
            [57, 'iron'],
            [24, 'bronze'],
            [10, 'steel'],
            [5, 'black'],
            [4, 'mithril'],
        ] as const
    ).flatMap(([weight, metal]) => parts.map((part): [number, string] => [weight / parts.length, `rs:${metal}_${part}`]));
export const MENDINGS: Record<string, Mending> = {
    'rs:broken_arrow': {
        skill: 'fletching',
        xp: 8,
        low: 180,
        high: 240,
        bench: 0,
        finds: [
            [57, 'rs:iron_arrow'],
            [24, 'rs:bronze_arrow'],
            [10, 'rs:steel_arrow'],
            [5, 'rs:headless_arrow'],
            [4, 'rs:mithril_arrow'],
        ],
    },
    'rs:broken_staff': {
        skill: 'crafting',
        xp: 14.5,
        low: 150,
        high: 240,
        bench: 0,
        finds: [
            [57, 'rs:staff'],
            [26, 'rs:magic_staff'],
            [5, 'rs:staff_of_water'],
            [4, 'rs:staff_of_air'],
            [4, 'rs:staff_of_earth'],
            [4, 'rs:staff_of_fire'],
        ],
    },
    'rs:rusty_sword': {
        skill: 'smithing',
        xp: 25,
        low: 100,
        high: 240,
        bench: 1,
        finds: [
            [20, 'rs:iron_sword'],
            [37, 'rs:iron_longsword'],
            [17, 'rs:bronze_sword'],
            [7, 'rs:bronze_longsword'],
            [6, 'rs:steel_sword'],
            [4, 'rs:steel_longsword'],
            [3, 'rs:black_sword'],
            [2, 'rs:black_longsword'],
            [4, 'rs:mithril_longsword'],
        ],
    },
    // Its odds are those of the armour, its own at Tindel Marchant's but for what he keeps back
    'rs:rusty_scimitar': { skill: 'smithing', xp: 25, low: 100, high: 240, bench: 1, finds: inMetals('scimitar') },
    'rs:damaged_armour': { skill: 'smithing', xp: 25, low: 75, high: 240, bench: 2, finds: inMetals('platebody') },
    'rs:broken_armour': { skill: 'smithing', xp: 25, low: 70, high: 240, bench: 2, finds: inMetals('platelegs', 'plateskirt') },
};
const repairBenches = piecesOf('workshop', 'repair').map(({ objects }) => objects[0]);
const ARMOUR_STAND = repairBenches[2];
/**
 * human_use_armour_repair_stand, at the plain bench too, and hammering_3; poh_human_whetstone. What it turns out to be is said in the same tick, in a box (OSRS,
 * rsprox 2601 tick 1231: an arrow at the bench).
 *
 * UNVERIFIED (MF-132): that the whetstone makes no sound, and that the stand sounds as the bench. A recording of each used would settle it.
 */
const MEND = [
    { animation: 3654, sound: 'rs:sound/hammering_3' },
    { animation: 3657, sound: undefined },
    { animation: 3654, sound: 'rs:sound/hammering_3' },
];
const mendAt = (player: Player, bench: number): void => {
    const { animation, sound } = MEND[bench];
    player.playAnimation(animation);
    if (sound) {
        player.playSound(sound);
    }
};

/** What a roll of 1 to 100 finds. */
export const mended = ({ finds }: Mending, roll: number): string => {
    let upTo = 0;
    return (finds.find(([weight]) => roll <= (upTo += weight)) ?? finds[finds.length - 1])[1];
};

const mend: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const key = findItem(item.itemId)!.key;
    const mending = MENDINGS[key];
    const bench = repairBenches.indexOf(object.objectId);
    const home = homeOf(player);
    if (!home || player.delayManager.isDelayed()) {
        return;
    }
    if (bench < mending.bench) {
        // OSRS, rsprox 2601 tick 1080; of a sword at the bench nobody has recorded what is said
        player.sendMessage(mending.bench === 2 ? 'You need an armour repair stand to repair armour.' : "You can't repair that here.");
        return;
    }
    mendAt(player, bench);
    // "Broken arrow": the arrow
    const old = findItem(key)!.name.toLowerCase().split(' ').slice(1).join(' ');
    takeItems(player, item.itemId, 1);
    if (!statRandom(player.skills.getLevel(mending.skill), mending.low, mending.high)) {
        await dialogue([player], [text => `The ${old} breaks beyond repair.`]);
        return;
    }
    const found = mended(mending, randomBetween(1, 100));
    giveOrDrop(player, { itemId: gameId(found), amount: 1 });
    player.skills.addExp(mending.skill, mending.xp);
    const name = findItem(found)!.name.toLowerCase();
    await dialogue([player], [text => `You repair the ${old} and find it is ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}.`]);
};

/**
 * Barrows armour at the stand: "If your Smithing level is 1, the cost will be nearly the same as normal. With 99 Smithing, the repair cost will be
 * practically halved" (the manual); half a hundredth a level, by the OSRS wiki.
 */
export const costAtStand = (cost: number, smithing: number): number => Math.ceil(cost * (1 - smithing / 200));

const repairArmour: itemOnObjectActionHandler = async ({ player, item }) => {
    const home = homeOf(player);
    const slot = player.inventory.items.indexOf(item);
    const costNow = (): number => {
        const held = player.inventory.items[slot];
        return held?.itemId === item.itemId ? costAtStand(itemFamilies.repairCost(held), player.skills.getLevel('smithing')) : 0;
    };
    const cost = costNow();
    if (!home || !cost) {
        return;
    }
    const name = findItem(item.itemId)!.name.toLowerCase();
    let agreed = false;
    await dialogue(
        [player],
        [
            text => `Would you like to repair your ${name} for ${cost} gp?`,
            options => ['Yes, please', [execute(() => (agreed = true))], 'No, thanks', []],
        ],
    );
    if (!agreed || homeOf(player) !== home || costNow() !== cost || player.delayManager.isDelayed()) {
        return;
    }
    if (coinsHeld(player) < cost) {
        player.sendMessage("You can't afford that.");
        return;
    }
    payCoins(player, cost);
    player.inventory.set(slot, itemFamilies.repaired(player.inventory.items[slot]!));
    mendAt(player, 2);
    player.sendMessage(`You repair your ${name} for ${cost}gp.`);
};

/** Whatever is brought to a bench: an old thing is mended, worn armour at the stand, and the rest cannot be (OSRS, rsprox 2601 tick 884: Torag's hammers at the bench). */
const useOnBench: itemOnObjectActionHandler = details => {
    const { player, object, item } = details;
    if (findItem(item.itemId)!.key in MENDINGS) {
        return mend(details);
    }
    const family = itemFamilies.familyOf(item.itemId);
    if (object.objectId === ARMOUR_STAND && family && family.baseId !== item.itemId) {
        return repairArmour(details);
    }
    if (homeOf(player)) {
        player.sendMessage("That can't be repaired.");
    }
};

export default {
    pluginId: 'rs:house_workshop',
    hooks: [
        { type: 'object_interaction', objectIds: [...workbenches.keys()], options: 'work-at', walkTo: true, handler: openBench },
        { type: 'button', widgetId: BENCH_SCREEN, buttonIds: KINDS.flatMap(({ buttons }) => buttons), handler: chooseKind },
        { type: 'object_interaction', objectIds: [...tables.keys()], options: 'craft', walkTo: true, handler: makeClockwork },
        { type: 'object_interaction', objectIds: [...toolStores.keys()], options: 'search', walkTo: true, handler: takeTool },
        { type: 'item_on_object', objectIds: repairBenches, walkTo: true, handler: useOnBench },
    ],
} satisfies ContentPlugin;
