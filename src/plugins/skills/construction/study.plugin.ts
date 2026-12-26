import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Teleports, teleportForTablet } from '@plugins/buttons/magic-teleports.plugin';
import { type CombatSpell, canCast, consumeRunes } from '@plugins/combat/core/spells';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { releaseSpell, spellForTablet } from '@plugins/skills/magic/utility-spells.plugin';
import { takeItems } from '@plugins/travel/fare';
import { homeOf } from './home';
import { piecesOf } from './rooms';

/**
 * What a study is for (Jagex's manual, article 2568, 28 August 2006): spells put into clay at the lectern, elemental staffs turned at the crystal
 * ball, stars to look at. The movements are by Jagex's names for them.
 */

/** The tablets, by their button on the lectern's screen (400); each lectern has those its two marks reach. */
const LECTERN_SCREEN = 400;
const EAGLE_VARP = 261;
const DEMON_VARP = 262;
interface Tablet {
    button: number;
    item: string;
    /** How far along the eagle's or the demon's row a lectern must be; every one has those without. */
    eagle?: number;
    demon?: number;
    key?: string;
    /** Read once it is wanted, as it needs the server's config. */
    spell: () => { cast: CombatSpell; experience: number; unlock?: string };
}
/** One that is no teleport, by its key. */
const casts = (key: string): Pick<Tablet, 'key' | 'spell'> => ({ key, spell: () => spellForTablet(key) });
const TABLETS: Tablet[] = [
    { button: 2, item: 'rs:ardougne_teleport', eagle: 2, spell: () => teleportForTablet(Teleports.Ardougne) },
    { button: 3, item: 'rs:bones_to_bananas', demon: 1, ...casts('rs:bones_to_bananas') },
    { button: 4, item: 'rs:bones_to_peaches:8015', demon: 3, ...casts('rs:bones_to_peaches') },
    { button: 5, item: 'rs:camelot_teleport', eagle: 2, spell: () => teleportForTablet(Teleports.Camelot) },
    { button: 6, item: 'rs:enchant_diamond', demon: 2, ...casts('rs:enchant_level4') },
    { button: 7, item: 'rs:enchant_dragonstn', demon: 3, ...casts('rs:enchant_level5') },
    { button: 8, item: 'rs:enchant_emerald', demon: 1, ...casts('rs:enchant_level2') },
    { button: 9, item: 'rs:enchant_onyx', demon: 3, ...casts('rs:enchant_level6') },
    { button: 10, item: 'rs:enchant_ruby', demon: 2, ...casts('rs:enchant_level3') },
    { button: 11, item: 'rs:enchant_sapphire', ...casts('rs:enchant_level1') },
    { button: 12, item: 'rs:falador_teleport', eagle: 1, spell: () => teleportForTablet(Teleports.Falador) },
    { button: 13, item: 'rs:lumbridge_teleport', eagle: 1, spell: () => teleportForTablet(Teleports.Lumbridge) },
    { button: 14, item: 'rs:teleport_to_house', eagle: 3, spell: () => teleportForTablet(Teleports.House) },
    { button: 15, item: 'rs:varrock_teleport', spell: () => teleportForTablet(Teleports.Varrock) },
    { button: 16, item: 'rs:watchtower_t_port', eagle: 3, spell: () => teleportForTablet(Teleports.Watchtower) },
];
/** Each lectern's eagle and demon: oak, eagle, demon, teak eagle, teak demon, mahogany eagle, mahogany demon. */
const MARKS: [eagle: number, demon: number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [2, 0],
    [0, 2],
    [3, 0],
    [0, 3],
];
const lecterns = new Map(piecesOf('study', 'lectern').map(({ objects }, place) => [objects[0], MARKS[place]]));
const SOFT_CLAY = 'rs:soft_clay';
/** poh_create_magic_tablet, and the same with a staff in the hand. */
const Create = { bare: 4067, withStaff: 4068, sound: 'rs:sound/wave_wand' };

/** The lectern each player has open. */
const studying = new WeakMap<Player, [eagle: number, demon: number]>();

const study: objectInteractionActionHandler = ({ player, object }) => {
    const marks = lecterns.get(object.objectId)!;
    if (!homeOf(player)) {
        return;
    }
    studying.set(player, marks);
    player.outgoingPackets.updateClientConfig(EAGLE_VARP, marks[0]);
    player.outgoingPackets.updateClientConfig(DEMON_VARP, marks[1]);
    player.interfaceState.openWidget(LECTERN_SCREEN, { slot: 'screen' });
};

/**
 * UNVERIFIED (MF-124): one every six ticks until the clay, the runes or the player's patience run out, and the line without clay, are 2009scape's. A
 * film of 2006-07 of tablets being made would settle them.
 */
const TICKS_A_TABLET = 6;

const makeTablets: buttonActionHandler = async ({ player, buttonId }) => {
    const marks = studying.get(player);
    const tablet = TABLETS.find(({ button }) => button === buttonId);
    if (!marks || !tablet || !player.interfaceState.widgetOpen('screen', LECTERN_SCREEN)) {
        return;
    }
    // What this lectern has not is dark on the screen, and nothing to press
    if (marks[0] < (tablet.eagle ?? 0) || marks[1] < (tablet.demon ?? 0)) {
        return;
    }
    const { cast, experience, unlock } = tablet.spell();
    if (unlock && !player.savedMetadata[unlock]) {
        return;
    }
    studying.delete(player);
    player.interfaceState.closeAllSlots();
    const home = homeOf(player);
    while (homeOf(player) === home) {
        if (!canCast(player, cast)) {
            return;
        }
        if (!player.inventory.has(gameId(SOFT_CLAY))) {
            player.sendMessage("You don't have enough materials.");
            return;
        }
        const wielded = findItem(player.equipment.items[3]?.itemId ?? -1)?.name ?? '';
        player.playAnimation(/staff/i.test(wielded) ? Create.withStaff : Create.bare);
        player.playSound(Create.sound);
        consumeRunes(player, cast);
        player.removeFirstItem(gameId(SOFT_CLAY));
        giveOrDrop(player, { itemId: gameId(tablet.item), amount: 1 });
        player.skills.addExp('magic', experience);
        try {
            await player.tickQueue.requestTicks({ ticks: TICKS_A_TABLET, type: QueueType.WEAK });
        } catch {
            // The player went on to something else
            return;
        }
    }
};

/** The spells in clay that are not teleports (those: teleport-tablets.plugin.ts), broken where one stands. */
const inClay = new Map(TABLETS.flatMap(({ item, key }) => (key ? [[gameId(item), key] as const] : [])));
/**
 * poh_tablet_break, together with the spell's own sound; the look is the spell's (the OSRS wiki's Bones to peaches (tablet)).
 *
 * UNVERIFIED (MF-168): the sound, by Jagex's name alone. A recording of a tablet broken that is no teleport would settle it.
 */
const BREAK_SOUND = 'rs:sound/poh_tablet_break';
const breakTablet: itemInteractionActionHandler = ({ player, itemId }) => {
    if (player.delayManager.isDelayed() || !releaseSpell(player, inClay.get(itemId)!)) {
        return;
    }
    takeItems(player, itemId, 1);
    player.playSound(BREAK_SOUND);
    void player.delayManager.scriptDelay(1).catch(() => undefined);
};

/**
 * The crystal balls turn an elemental staff to another element: a plain one for nothing, a battlestaff for 100 of its new runes at the second or the
 * third, a mystic one for 1,000 at the third (the manual; for a plain one it asks nothing, as the OSRS wiki says too).
 *
 * UNVERIFIED (MF-125): what is said is ours, no source having it. A film of 2006-07 of a staff turned would settle it.
 */
interface Element {
    name: string;
    rune: string;
    /** The three staffs, and the movement of each going to the ball; coming back is the next. */
    staffs: string[];
    seqs: number[];
}
const ELEMENTS: Element[] = [
    {
        name: 'Air',
        rune: 'rs:air_rune',
        staffs: ['rs:staff_of_air', 'rs:air_battlestaff', 'rs:mystic_air_staff'],
        seqs: [4043, 4051, 4059],
    },
    {
        name: 'Water',
        rune: 'rs:water_rune',
        staffs: ['rs:staff_of_water', 'rs:water_battlestaff', 'rs:mystic_water_staff'],
        seqs: [4047, 4055, 4063],
    },
    {
        name: 'Earth',
        rune: 'rs:earth_rune',
        staffs: ['rs:staff_of_earth', 'rs:earth_battlestaff', 'rs:mystic_earth_staff'],
        seqs: [4045, 4053, 4061],
    },
    {
        name: 'Fire',
        rune: 'rs:fire_rune',
        staffs: ['rs:staff_of_fire', 'rs:fire_battlestaff', 'rs:mystic_fire_staff'],
        seqs: [4049, 4057, 4065],
    },
];
const TURN_COSTS = [0, 100, 1000];
const balls = piecesOf('study', 'crystal_ball').map(({ objects }) => objects[0]);

const turnStaff: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const from = ELEMENTS.find(({ staffs }) => staffs.some(staff => gameId(staff) === item.itemId))!;
    const kind = from.staffs.findIndex(staff => gameId(staff) === item.itemId);
    if (!homeOf(player)) {
        return;
    }
    if (balls.indexOf(object.objectId) < kind) {
        player.sendMessage('This staff needs a stronger crystal ball.');
        return;
    }
    let to: Element | null = null;
    await dialogue(
        [player],
        [
            options =>
                ELEMENTS.filter(element => element !== from).flatMap((element): [string, DialogueTree] => [
                    element.name,
                    [execute(() => (to = element))],
                ]),
        ],
    );
    const chosen = to as Element | null;
    const slot = player.inventory.findIndex(item.itemId);
    if (!chosen || slot < 0 || !homeOf(player) || player.delayManager.isDelayed()) {
        return;
    }
    const cost = TURN_COSTS[kind];
    if (player.inventory.amount(gameId(chosen.rune)) < cost) {
        player.sendMessage(`You need ${cost} ${chosen.name.toLowerCase()} runes to do that.`);
        return;
    }
    takeItems(player, gameId(chosen.rune), cost);
    player.inventory.set(slot, { itemId: gameId(chosen.staffs[kind]), amount: 1 });
    player.playAnimation(from.seqs[kind]);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.playAnimation(chosen.seqs[kind] + 1);
};

/** human_use_telescope, and the telescope's own. */
const LOOK = 3649;
const TELESCOPE_TURNS = 3650;
const LOOK_TICKS = 6;
/**
 * What the player says of the stars.
 *
 * UNVERIFIED (MF-126): the OSRS wiki's Transcript:Telescope, "Historical dialogue": before the shooting stars of 2008. A film of 2006-07 would settle it.
 */
const STARS: string[][] = [
    ["It's overcast. I can't see anything."],
    ['Hmm... are the stars really small, or are they just a long way off?'],
    ['One of those stars... has little stars moving around it... interesting...'],
    ['Oh no! A giant space-spider is eating the moon!', 'Oh, it was just a spider crawling across the lens!'],
    ["My goodness... it's full of stars!"],
];

const observe: objectInteractionActionHandler = async ({ player, object }) => {
    if (!homeOf(player)) {
        return;
    }
    player.playAnimation(LOOK);
    player.instance.animateGameObject(object, TELESCOPE_TURNS);
    try {
        await player.delayManager.scriptDelay(LOOK_TICKS - 1);
    } catch {
        return;
    }
    const lines = STARS[Math.floor(random() * STARS.length)];
    await dialogue(
        [player],
        lines.map(line => player => [Mood.neutral, line]),
    );
};

/**
 * A chart on the wall: "you squint at the chart and try to make sense of it" is all the OSRS wiki tells of it.
 *
 * UNVERIFIED (MF-126): the words are those, turned into a line. A film of 2006-07 of one studied would settle it.
 */
const squint: objectInteractionActionHandler = ({ player }) => player.sendMessage('You squint at the chart and try to make sense of it.');

const allOf = (spot: string): number[] => piecesOf('study', spot).flatMap(({ objects }) => objects);

export default {
    pluginId: 'rs:house_study',
    hooks: [
        { type: 'object_interaction', objectIds: [...lecterns.keys()], options: 'study', walkTo: true, handler: study },
        { type: 'button', widgetId: LECTERN_SCREEN, buttonIds: TABLETS.map(({ button }) => button), handler: makeTablets },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: [...inClay.keys()], options: 'break', handler: breakTablet },
        { type: 'item_on_object', objectIds: balls, itemIds: ELEMENTS.flatMap(({ staffs }) => staffs), walkTo: true, handler: turnStaff },
        { type: 'object_interaction', objectIds: allOf('telescope'), options: 'observe', walkTo: true, handler: observe },
        { type: 'object_interaction', objectIds: allOf('wall_chart'), options: 'study', walkTo: true, handler: squint },
    ],
} satisfies ContentPlugin;
