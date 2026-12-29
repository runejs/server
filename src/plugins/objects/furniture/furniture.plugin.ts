import type { ObjectRef } from '@engine/action/hook/hook-refs';
import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { inTutorial } from '@plugins/tutorial-island/progress';
import type { LandscapeObject } from '@runejs/filestore';
import { opens, search, somethingInside } from '../../../../data/config/furniture.json';
import { afterTheGesture } from './after-the-gesture';

/**
 * The furniture of the game's houses and castles, with the game's own lines: crates, boxes, sacks, bookcases and hay
 * that are searched, and chests, drawers, wardrobes and coffins that open and shut again. Which object is which is in
 * data/config/furniture.json, with where each line comes from; furniture.test.ts holds that list to the cache, so no
 * crate is forgotten. From the OSRS recordings where they have it, else 2004scape's and Lost City 377's `general_use`
 * scripts. Now and then a search turns up some small thing, as it did until the spring of 2007 (`somethingInside` there).
 *
 * Content gives one particular piece its own behaviour with an object hook pinned to its tile (`at`), which
 * replaces these hooks there: a quest's clue in a bookcase, a chest with something in it.
 */

const OPEN_CHEST_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const OPEN_WARDROBE_ANIMATION = 545;
/** human_pickupfloor, bending into the hay (OSRS cap1718). */
const SEARCH_HAY_ANIMATION = 827;
const CHEST_SOUNDS = { open: 'rs:sound/chest_open', close: 'rs:sound/chest_close' };
/** Recorded on Draynor Village's wardrobes, 5622 (OSRS cap3202). */
// UNVERIFIED (SO-2): that the other spooky wardrobe, 388, sounds the same is by likeness. A recording of it would settle it.
const WARDROBE_SOUNDS = { open: 'rs:sound/wardrobe_open', close: 'rs:sound/wardrobe_close' };
const CUPBOARD_SOUNDS = { open: 'rs:sound/cupboard_open', close: 'rs:sound/cupboard_close' };
/**
 * drawer_open and drawer_close, as OSRS records them: 350 both ways (3170 t5643, t5648), 5618 opened (1885 t8196). Lost City has them silent.
 *
 * UNVERIFIED (MT-75): 348 and 352 are taken for the same: nobody opens one in a recording but for a trail's clue. A recording would settle it.
 */
const DRAWER_SOUNDS = { open: 'rs:sound/drawer_open', close: 'rs:sound/drawer_close' };
/** Three cupboards say it otherwise: the Sorcerer's Tower's, the Fight Arena's and the Ranging Guild's (cupboards.rs2). */
const CUPBOARDS_SEARCHED = [
    { x: 2698, y: 3404, level: 0 },
    { x: 2589, y: 3182, level: 0 },
    { x: 2660, y: 3426, level: 0 },
];
/**
 * Quests' own chests that open into the ordinary one, 378: nothing is found in them, and they fall shut by themselves alone (Lost City
 * 377's chests.rs2, is_quest_chest). The Underground Pass's, and Watch Tower's: Toban's and the two in the streets of Gu'Tanoth.
 */
const QUEST_CHESTS = [
    { x: 2136, y: 4578, level: 1 },
    { x: 2575, y: 3031, level: 0 },
    { x: 2526, y: 3032, level: 0 },
    { x: 2511, y: 3024, level: 0 },
];
const COFFIN_SOUNDS = { open: 'rs:sound/coffin_open', close: 'rs:sound/coffin_close' };
// How long a chest or drawer stays open before it shuts itself, and a wardrobe or coffin
const STAYS_OPEN_TICKS = standsFor(300);
const WARDROBE_STAYS_OPEN_TICKS = standsFor(500);
/** Recorded twice at 378 (OSRS 3231, t4991 and t4996). */
const EMPTY_CHEST = 'You search the chest but find nothing.';
// One wardrobe in 21 has a skeleton in it
const SKELETON_CHANCE = 21;

const refs = (ids: number[]): ObjectRef[] => ids.map(id => `rs:object/${id}`);

const BOOKCASE_LINES = [
    'None of them look very interesting.',
    'You find nothing to interest you.',
    "You don't find anything that you'd ever want to read.",
    "It's full of books, but none of them look very interesting.",
];

const say =
    (message: string): objectInteractionActionHandler =>
    ({ player }) =>
        player.sendMessage(message);

/** p_delay: the player is held for n ticks and one. */
const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

/** A search that says there is nothing, but for the few that find some small thing (Lost City 377's findsomethingnice.rs2). Not for a newcomer. */
const searches =
    (what: string, nothing: string): objectInteractionActionHandler =>
    async ({ player }) => {
        if (inTutorial(player) || randomBetween(1, somethingInside.oneIn) !== 1) {
            player.sendMessage(nothing);
            return;
        }
        player.sendMessage(`You search the ${what}...`);
        await pDelay(player, 2);
        const { things } = somethingInside;
        const { item: found, called, upTo } = things[randomBetween(0, things.length - 1)];
        giveOrDrop(player, { itemId: gameId(found), amount: randomBetween(1, upTo ?? 1) });
        await dialogue([player], [item => [found, `You've found ${called}!`]]);
    };

const searchBooks: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the books...');
    await pDelay(player, 1);
    player.sendMessage(BOOKCASE_LINES[Math.floor(random() * BOOKCASE_LINES.length)]);
};

/** The Exam Centre's: every student but the player has been at them. */
const searchExamShelf: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search through the bookcase...');
    await pDelay(player, 0);
    await dialogue(
        [player],
        [
            text =>
                "The label on this shelf reads 'Earth Sciences'; however, the helpful books have been taken. It looks like the other students got to them first.",
        ],
    );
};

/** Mod Ash's odds, 25 October 2018 (the OSRS wiki's Haystack); 71 recorded searches gave 9 needles and 1 prick. */
const SHARP_PERCENT = 2;
const NEEDLE_PERCENT = 10;

/** Hay: a bend into it, and three ticks later a needle, something sharp, or nothing (OSRS caps 1718 and 3179). */
const searchHay =
    (what: string): objectInteractionActionHandler =>
    async ({ player }) => {
        player.sendMessage(`You search the ${what}...`);
        player.playAnimation(SEARCH_HAY_ANIMATION);
        await pDelay(player, 2);
        const roll = Math.floor(random() * 100);
        if (roll < SHARP_PERCENT) {
            dealDamage(player, { damage: 1, atOnce: true });
            await dialogue([player], [player => [Mood.sad, `Ow! There's something sharp in there!`]]);
        } else if (roll < SHARP_PERCENT + NEEDLE_PERCENT) {
            giveOrDrop(player, { itemId: gameId('rs:needle'), amount: 1 });
            await dialogue([player], [player => [Mood.happy, `Wow! A needle!\nNow what are the chances of finding that?`]]);
        } else {
            player.sendMessage('You find nothing of interest.');
        }
    };

const open =
    (openId: (object: LandscapeObject) => number, animation: number, ticks: number, sound?: string): objectInteractionActionHandler =>
    ({ player, object }) =>
        afterTheGesture(player, { animation, sound }, () => void showStage(player.instance, object, openId(object), ticks));

/**
 * Shut, it is what the map has there again. Where the map has another thing (a quest's chest that opens as the ordinary one) or has it standing open, an ordinary
 * shut one stands there for as long as an opened one would, to be opened like any other, and then the map's own is back: recorded at the Digsite's chest (OSRS
 * 3231, t5249 and t5548).
 */
const shut =
    (closedId: number, sound?: string, ticks = STAYS_OPEN_TICKS): objectInteractionActionHandler =>
    ({ player, object }) =>
        afterTheGesture(player, { animation: CLOSE_ANIMATION, sound }, () => void showStage(player.instance, object, closedId, ticks));

/** Coffins: a line and a creak each way, and no animation (Lost City 377's coffins.rs2). */
// The lines and both creaks are recorded at another coffin of our cache's (OSRS 376 t5345 to t5350). UNVERIFIED (SO-4): the time it stays open, Lost
// City 377's; no recording has a coffin of these.
const openCoffin =
    (openId: number): objectInteractionActionHandler =>
    ({ player, object }) => {
        player.sendMessage('The coffin creaks open...');
        player.playSound(COFFIN_SOUNDS.open);
        void showStage(player.instance, object, openId, WARDROBE_STAYS_OPEN_TICKS);
    };

const closeCoffin =
    (closedId: number): objectInteractionActionHandler =>
    ({ player, object }) => {
        player.sendMessage('You close the coffin.');
        player.playSound(COFFIN_SOUNDS.close);
        void showStage(player.instance, object, closedId, WARDROBE_STAYS_OPEN_TICKS);
    };

/**
 * Whether the furniture's script waits the arrive delay itself (2004Scape's p_arrivedelay), holding a player who
 * walked up a second tick: bookcases, opening and shutting chests and drawers, and every wardrobe option do;
 * crates, boxes, sacks and searching an open chest or drawers do not.
 */
type Waits = 'arrive-delay' | 'no-arrive-delay';

const hook = (
    objectIds: ObjectRef[],
    options: string,
    handler: objectInteractionActionHandler,
    waits: Waits = 'no-arrive-delay',
): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    scriptArriveDelay: waits === 'arrive-delay',
    handler,
});

export default {
    pluginId: 'rs:furniture',
    hooks: [
        hook(refs(search.crate.objects), 'search', searches('crate', 'You search the crate but find nothing.')),
        hook(refs(search.boxes.objects), 'search', searches('boxes', 'There is nothing interesting in these boxes.')),
        hook(refs(search.sacks.objects), 'search', searches('sacks', "There's nothing interesting in these sacks.")),
        hook(refs(search.books.objects), 'search', searchBooks, 'arrive-delay'),
        hook(refs(search.examCentre.objects), 'search', searchExamShelf, 'arrive-delay'),
        ...(['haystack', 'hay bale', 'hay bales'] as const).map(kind => hook(refs(search[kind].objects), 'search', searchHay(kind))),

        ...opens.chests.flatMap(chest => [
            hook(
                refs([chest.closed]),
                'open',
                open(() => chest.open, OPEN_CHEST_ANIMATION, STAYS_OPEN_TICKS, CHEST_SOUNDS.open),
                'arrive-delay',
            ),
            hook(refs([chest.open]), 'search', chest.alwaysEmpty ? say(EMPTY_CHEST) : searches('chest', EMPTY_CHEST)),
            ...['shut', 'close'].map(option => hook(refs([chest.open]), option, shut(chest.closed, CHEST_SOUNDS.close), 'arrive-delay')),
        ]),
        ...['search', 'shut'].map(option => ({ ...hook(refs([378]), option, say(NOTHING_INTERESTING)), at: QUEST_CHESTS })),

        ...opens.drawers.flatMap(drawers => [
            hook(
                refs([drawers.closed]),
                'open',
                open(() => drawers.open, OPEN_CHEST_ANIMATION, STAYS_OPEN_TICKS, DRAWER_SOUNDS.open),
                'arrive-delay',
            ),
            hook(refs([drawers.open]), 'shut', shut(drawers.closed, DRAWER_SOUNDS.close), 'arrive-delay'),
            hook(refs([drawers.open]), 'search', searches('drawers', 'The drawers are empty.')),
        ]),

        // "You search the cupboard but find nothing.", both sounds and both animations are recorded at a cupboard of Nardah's (OSRS 333 t1396 to t1404).
        // UNVERIFIED (SO-6): "The cupboard is empty.", Lost City 377's (cupboards.rs2).
        ...opens.cupboards.flatMap(cupboard => [
            hook(
                refs([cupboard.closed]),
                'open',
                open(() => cupboard.open, OPEN_CHEST_ANIMATION, STAYS_OPEN_TICKS, CUPBOARD_SOUNDS.open),
                'arrive-delay',
            ),
            hook(refs([cupboard.open]), 'search', say('The cupboard is empty.')),
            { ...hook(refs([cupboard.open]), 'search', say('You search the cupboard but find nothing.')), at: CUPBOARDS_SEARCHED },
            ...['shut', 'close'].map(option =>
                hook(refs([cupboard.open]), option, shut(cupboard.closed, CUPBOARD_SOUNDS.close), 'arrive-delay'),
            ),
        ]),

        ...opens.wardrobes.flatMap(wardrobe => [
            hook(
                refs([wardrobe.closed]),
                'open',
                open(
                    () => (Math.floor(random() * SKELETON_CHANCE) === 0 ? wardrobe.skeleton : wardrobe.open),
                    OPEN_WARDROBE_ANIMATION,
                    WARDROBE_STAYS_OPEN_TICKS,
                    WARDROBE_SOUNDS.open,
                ),
                'arrive-delay',
            ),
            hook(refs([wardrobe.open]), 'search', searches('wardrobe', 'The wardrobe is empty.'), 'arrive-delay'),
            hook(refs([wardrobe.skeleton]), 'search', say("Eek! There's a skeleton in there."), 'arrive-delay'),
            hook(
                refs([wardrobe.open, wardrobe.skeleton]),
                'close',
                shut(wardrobe.closed, WARDROBE_SOUNDS.close, WARDROBE_STAYS_OPEN_TICKS),
                'arrive-delay',
            ),
        ]),

        ...opens.coffins.flatMap(coffin => [
            hook(refs([coffin.closed]), 'open', openCoffin(coffin.open)),
            hook(refs([coffin.open]), 'close', closeCoffin(coffin.closed)),
        ]),
    ],
};
