import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The furniture of the game's houses and castles, with the game's own lines: bookcases, crates, boxes and sacks
 * that hold nothing, and chests, drawers and the spooky wardrobe that open, can be searched and shut. Ported from
 * 2004scape's `general_use` scripts; every crate there is an empty one. Its rare "find something nice" roll is
 * left out.
 *
 * Content gives one particular piece its own behaviour with an object hook pinned to its tile (`at`), which
 * replaces these hooks there: a quest's clue in a bookcase, a chest with something in it.
 */

const OPEN_CHEST_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const OPEN_WARDROBE_ANIMATION = 545;
const CHEST_OPEN_SOUND = 52;
const CHEST_CLOSE_SOUND = 51;
// How long a chest or drawer stays open before it shuts itself, and the wardrobe
const STAYS_OPEN_TICKS = 300;
const WARDROBE_STAYS_OPEN_TICKS = 500;
// One wardrobe in 21 has a skeleton in it
const SKELETON_CHANCE = 21;

const BOOKCASES = ['rs:object/380', 'rs:object/381'];
const CRATES = ['rs:object/354', 'rs:object/355', 'rs:object/356', 'rs:object/357', 'rs:object/358', 'rs:object/366'];
const BOXES = ['rs:object/359', 'rs:object/360', 'rs:object/361'];
const SACKS = ['rs:object/365'];
const CHEST = { closed: 375, open: 378 };
const DRAWERS = [
    { closed: 348, open: 349 },
    { closed: 350, open: 351 },
    { closed: 352, open: 353 },
];
const WARDROBE = { closed: 388, open: 389, skeleton: 390 };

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

const searchBookcase: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the bookcase...');
    await player.delayManager.applyDelay(1);
    player.sendMessage(BOOKCASE_LINES[Math.floor(random() * BOOKCASE_LINES.length)]);
};

const open =
    (openId: (object: LandscapeObject) => number, animation: number, ticks: number, sound?: number): objectInteractionActionHandler =>
    ({ player, object }) => {
        player.playAnimation(animation);
        if (sound !== undefined) {
            player.playSound(sound, 7);
        }
        void player.instance.replaceGameObject(openId(object), object, ticks);
    };

const shut =
    (closedId: number, sound?: number): objectInteractionActionHandler =>
    ({ player, object }) => {
        player.playAnimation(CLOSE_ANIMATION);
        if (sound !== undefined) {
            player.playSound(sound, 7);
        }
        player.instance.despawnGameObject(object);
        player.instance.showGameObject({ ...object, objectId: closedId });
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
        hook(BOOKCASES, 'search', searchBookcase, 'arrive-delay'),
        hook(CRATES, 'search', say('You search the crate but find nothing.')),
        hook(BOXES, 'search', say('There is nothing interesting in these boxes.')),
        hook(SACKS, 'search', say("There's nothing interesting in these sacks.")),

        hook(
            [CHEST.closed],
            'open',
            open(() => CHEST.open, OPEN_CHEST_ANIMATION, STAYS_OPEN_TICKS, CHEST_OPEN_SOUND),
            'arrive-delay',
        ),
        hook([CHEST.open], 'search', say('You find nothing.')),
        hook([CHEST.open], 'shut', shut(CHEST.closed, CHEST_CLOSE_SOUND), 'arrive-delay'),

        ...DRAWERS.flatMap(drawers => [
            hook(
                [drawers.closed],
                'open',
                open(() => drawers.open, OPEN_CHEST_ANIMATION, STAYS_OPEN_TICKS),
                'arrive-delay',
            ),
            hook([drawers.open], 'search', say('The drawers are empty.')),
            hook([drawers.open], 'shut', shut(drawers.closed), 'arrive-delay'),
        ]),

        hook(
            [WARDROBE.closed],
            'open',
            open(
                () => (Math.floor(random() * SKELETON_CHANCE) === 0 ? WARDROBE.skeleton : WARDROBE.open),
                OPEN_WARDROBE_ANIMATION,
                WARDROBE_STAYS_OPEN_TICKS,
            ),
            'arrive-delay',
        ),
        hook([WARDROBE.open], 'search', say('The wardrobe is empty.'), 'arrive-delay'),
        hook([WARDROBE.skeleton], 'search', say("Eek! There's a skeleton in there."), 'arrive-delay'),
        hook([WARDROBE.open, WARDROBE.skeleton], 'close', shut(WARDROBE.closed), 'arrive-delay'),
    ],
};
