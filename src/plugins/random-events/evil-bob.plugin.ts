import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { STANDARD_LOOK, leaveByTeleport } from '@plugins/buttons/magic-teleports.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { type Stay, awaited, roomEvent, stayIn } from './core/rooms';

/**
 * Evil Bob's island in ScapeRune, where everything is the wrong way round: the player is his slave until he sleeps, and he sleeps when
 * he has had the fish he likes. One of his servants shows where those are caught; they come out of the sea cooked, and are uncooked for
 * him. Fish from another side cost one more of the right ones.
 *
 * What is said on the island and after, that it is one for everybody, that two fish are enough, that the net is of no use to one who has not
 * been told where, for each catch anew, and that a logout changes nothing are on a film of 6 July 2006 (M4efMeE4XDI). The servant's camera,
 * the ticks and the look of the way out are recorded in OSRS (73 and 1718). How he takes a player ("meow", and what they cry) and "Welcome
 * back to RuneScape." are the RuneScape wiki's of 1 August 2007; the 650 experience, in Magic for one taken from their spells and in
 * Fishing for anyone else, Jagex's (2 November 2006).
 *
 * UNVERIFIED (MR-67): the camera of the southern and western statues, which is the two recorded ones' turned round; that a try at the net
 * never fails; and what is said of a wrong fish, and to one who would eat any, which is on no film: the second is in a box as what is said of
 * a catch is.
 */
const KEY = 'evil bob';
const ISLANDER = 'rs:evil_bob:2479';
const SERVANTS = ['rs:servant:2480', 'rs:servant:2481'];
const NET = 'rs:small_fishing_net:6209';
/** The fish he likes and those he does not, as they are caught and as he wants them. */
const LIKED = { caught: 'rs:fishlike_thing', raw: 'rs:raw_fishlike_thing' };
const DISLIKED = { caught: 'rs:fishlike_thing:6206', raw: 'rs:raw_fishlike_thing:6204' };
const CAUGHT = [LIKED.caught, DISLIKED.caught];
const RAW = [LIKED.raw, DISLIKED.raw];

const FISH_WANTED = 2;
const EXPERIENCE = 650;

const Seq = { NETS: 620, UNCOOKS: { id: 897, delay: 30 }, RASPBERRY: { id: 2110, delay: 10 } };
const CATCH_TICKS = 9;
const RASPBERRY_TICKS = 5;
const WATCH_WINDOW = 186;
const WATCH_TICKS = 8;

interface Shore {
    isHere: (x: number, y: number) => boolean;
    /** Where the camera looks first (the statue), and where it goes and looks in the end. */
    statue: [x: number, y: number];
    to: [x: number, y: number];
    at: [x: number, y: number];
}
const SHORES: Shore[] = [
    { isHere: (_, y) => y >= 4790, statue: [2526, 4786], to: [2527, 4783], at: [2527, 4785] },
    { isHere: x => x >= 2542, statue: [2538, 4776], to: [2535, 4776], at: [2537, 4776] },
    { isHere: (_, y) => y <= 4765, statue: [2525, 4767], to: [2524, 4770], at: [2524, 4768] },
    { isHere: x => x <= 2511, statue: [2514, 4776], to: [2517, 4776], at: [2515, 4776] },
];
/** The camera sets out from beside the servants. */
const CAMERA_FROM: [x: number, y: number] = [2526, 4777];
const AT_ONCE: CameraSpeed = { base: 232, scale: 232 };
const SLOWLY: CameraSpeed = { base: 2, scale: 2 };

interface Slavery {
    /** Which of the shores has the fish he likes. */
    shore: number;
    wanted: number;
    asleep: boolean;
    /** The servant has told them all, and has shown them where to fish next. */
    knows: boolean;
    isShown: boolean;
}
const newSlavery = (): Slavery => ({ shore: anyShore(), wanted: FISH_WANTED, asleep: false, knows: false, isShown: false });
const anyShore = (): number => Math.floor(random() * SHORES.length);
const slaveryIn = (stay: Stay): Slavery => {
    stay.remembers.slavery ??= newSlavery();
    return stay.remembers.slavery as Slavery;
};
const slaveryOf = (player: Player): Slavery | undefined => {
    const stay = stayIn(player, KEY);
    return stay && slaveryIn(stay);
};

const leaves = awaited<void>();

const talks = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: ISLANDER, key: 'bob' }], tree);

const catches = (player: Player, words: string): Promise<boolean> => dialogue([player], [text => words]);

const ARRIVES: DialogueTree = [
    player => [Mood.quiz, 'Huh?'],
    player => [Mood.angry, 'Where am I?'],
    bob => [Mood.happy, 'On my island.'],
    player => [Mood.angry, 'Take me to your leader!'],
    bob => [Mood.happy, 'I am your leader, you are but a slave!'],
    player => [Mood.angry, 'I am not a slave! I am a free person!'],
    bob => [Mood.evillaugh, 'Ah-ha-ha-ha-ha-ha!'],
];

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: {
            npc: 'rs:evil_bob',
            says: () => 'Meow!',
            sound: 'rs:sound/cat_attack',
            cry: 'No... what? Noooooooo!',
        },
        lands: new Position(2528, 4772, 0),
        bounds: { x: 2509, y: 4764, w: 35, h: 28, level: 0 },
        shared: true,
        welcomesBack: 'Welcome to ScapeRune.',
        cast: [
            { npc: ISLANDER, at: new Position(2524, 4777, 0), face: 'SOUTH' },
            { npc: SERVANTS[0], at: new Position(2526, 4778, 0), face: 'SOUTH' },
            { npc: SERVANTS[1], at: new Position(2527, 4777, 0), face: 'SOUTH' },
        ],
        lies: {
            item: NET,
            at: [
                [2516, 4784],
                [2518, 4768],
                [2520, 4786],
                [2533, 4769],
                [2533, 4784],
                [2535, 4772],
                [2536, 4783],
            ].map(([x, y]) => new Position(x, y, 0)),
            respawns: 100,
        },
        // There has to be room for a net and a fish: a player may put something down, and has it again
        shuts: [],
        takenBack: [NET, ...CAUGHT, ...RAW],
        plays: async stay => {
            const { player } = stay;
            // Where the fish is, from the first
            slaveryIn(stay);
            if (!stay.isBack) {
                player.sendMessage('Welcome to ScapeRune.');
                void talks(player, ARRIVES);
            }
            await leaves.next(stay);
            player.playAnimation(Seq.RASPBERRY);
            player.forceChat('Be seeing you!');
            await stay.ticks(RASPBERRY_TICKS);
            const isMagic = stay.work === 'spells';
            await stay.until(leaveByTeleport(player, STANDARD_LOOK));
            return back => {
                back.sendMessage('Welcome back to RuneScape.');
                back.skills.addExp(isMagic ? 'magic' : 'fishing', EXPERIENCE);
                void dialogue(
                    [back],
                    [
                        player => [Mood.quiz, 'Now what was that all about? Did any of that really happen?'],
                        text => `You feel somehow that you've become better at ${isMagic ? 'magic' : 'fishing'}.`,
                    ],
                );
            };
        },
        // They arrive as by any teleport
        arrives: () => undefined,
    }),
);

/** The servant points, and the player watches: nothing they do counts meanwhile. */
const showsTheShore = async (stay: Stay, { shore }: Slavery): Promise<void> => {
    const { player } = stay;
    const hold = player.lock.hold('cutscene');
    const { camera, interfaceState } = player;
    const { statue, to, at } = SHORES[shore];
    try {
        interfaceState.openScreenOverlayWidget(WATCH_WINDOW);
        const target = ([x, y]: [number, number], height: number) => ({ x, y, height });
        camera.moveTo(target(CAMERA_FROM, 550), AT_ONCE);
        camera.lookAt(target(statue, 350), AT_ONCE);
        camera.moveTo(target(to, 500), SLOWLY);
        camera.lookAt(target(at, 250), SLOWLY);
        await stay.ticks(WATCH_TICKS);
    } finally {
        camera.reset();
        interfaceState.closeScreenOverlayWidget(WATCH_WINDOW);
        interfaceState.closeAllSlots();
        hold.release();
    }
};

const asksServant: npcInteractionActionHandler = async ({ player, npc }) => {
    const stay = stayIn(player, KEY);
    const slavery = slaveryOf(player);
    if (!stay || !slavery) {
        return;
    }
    const asks: DialogueTree = [
        player => [Mood.angry, "I need help, I've been kidnapped by an evil cat!"],
        servant => [Mood.scared, "Meow! Errr... I c-c-c-can't help you... He'll kill us all!"],
        player => [Mood.angry, "Now you listen to me! He's just a little cat! There must be something I can do!"],
        servant => [Mood.scared, 'F-f-f-fish... give him the f-f-f-fish he likes and he might f-f-f-fall asleep.'],
    ];
    const isTold = await dialogue(
        [player, { npc, key: 'servant' }],
        [
            ...(slavery.knows ? [] : asks),
            servant => [Mood.scared, 'Look... over t-t-there! That fishing spot c-c-contains the f-f-f-fish he likes.'],
        ],
    );
    if (isTold) {
        Object.assign(slavery, { knows: true, isShown: true });
        // It ends with the stay
        await showsTheShore(stay, slavery).catch(() => undefined);
    }
};

const HUNGRY: DialogueTree = [
    player => [Mood.angry, 'What fish, where?'],
    bob => [Mood.neutral, 'Talk to my other servants, and hurry it up!'],
];

const talksToBob: npcInteractionActionHandler = ({ player }) => {
    const slavery = slaveryOf(player);
    if (!slavery) {
        return;
    }
    if (slavery.asleep) {
        player.sendMessage('Evil Bob appears to be sleeping, best not to wake him up.');
        return;
    }
    const name = player.displayName;
    void talks(player, [
        player => [Mood.angry, 'Let me out of here!'],
        bob => [Mood.evillaugh, `I will never let you go, ${name}!`],
        options => [
            'Why not?',
            [
                player => [Mood.quiz, 'Why not?'],
                bob => [Mood.confused, 'Uhm...'],
                bob => [Mood.angry, 'Because I say so! And because I can never have enough servants!'],
                bob => [Mood.neutral, "Now catch me some fish, I'm hungry."],
                ...HUNGRY,
            ],
            "What's it all about?",
            [
                player => [Mood.quiz, "What's it all about?"],
                bob => [Mood.neutral, "Sit down and I'll tell you. It's a question of servant shortage."],
                player => [Mood.neutral, 'Go on.'],
                bob => [Mood.neutral, 'You are a skilled worker. A human like you is worth a great deal as a slave.'],
                player => [Mood.angry, 'A slave?? I will have nothing to do with you. Is that clear? Absolutely nothing.'],
                bob => [
                    Mood.neutral,
                    "Now be reasonable little human. It's just a matter of time before you will do everything I ask you to. Play along and this can be a very nice place.",
                ],
                player => [
                    Mood.angry,
                    "I will not make any deals with you. I'm a human. I will not be pushed, numbered, meowed at, teleported or enslaved. My life is my own.",
                ],
                bob => [Mood.quiz, 'Is it?'],
                player => [Mood.angry, "Yes. You won't hold me."],
                bob => [Mood.quiz, "Won't I?"],
                bob => [Mood.evillaugh, "Let me assure you there's no way out."],
                bob => [Mood.evillaugh, 'Just ask my servants!'],
            ],
            "How is it possible that you're talking?",
            [
                player => [Mood.quiz, "How is it possible that you're talking?"],
                bob => [Mood.quiz, "How is it possible that you're not meowing?"],
                player => [Mood.confused, 'Meowing?? Why would I be meowing?'],
                bob => [
                    Mood.neutral,
                    "Most humans do, that's why I'm wearing this amulet of Man speak... but I do try to train my staff in civilised speech.",
                ],
                bob => [
                    Mood.neutral,
                    'Ah, but I suppose things are slightly different in your world... what a dreadful place that must be.',
                ],
                player => [Mood.sad, "I think I'm getting a headache..."],
            ],
            'What did you do to Bob?',
            [
                player => [Mood.quiz, 'What did you do to Bob?'],
                bob => [Mood.quiz, 'Bob? I am Bob!'],
                bob => [Mood.neutral, 'Oh, you mean the Bob in your world? Nothing. I am an incarnation of Bob here on ScapeRune.'],
                player => [Mood.confused, 'What, you mean this is... like some kind of mirror land?'],
                bob => [Mood.neutral, `Something like that... somewhere in ScapeRune there must be a human servant called ${name}.`],
                bob => [Mood.angry, 'But you work just as well for me! Now get to work, human! Fish for me!'],
            ],
        ],
    ]);
};

const takeOne = (player: Player, key: string): boolean => player.removeFirstItem(gameId(key)) !== -1;

const feeds: itemOnNpcActionHandler = ({ player, npc: bob, item }) => {
    const slavery = slaveryOf(player);
    if (!slavery) {
        return;
    }
    if (slavery.asleep) {
        player.sendMessage('Evil Bob appears to be sleeping, best not to wake him up.');
        return;
    }
    const is = (keys: string[]): boolean => keys.some(key => gameId(key) === item.itemId);
    if (is(CAUGHT)) {
        void talks(player, [
            bob => [Mood.angry, 'What, are you giving me cooked fish? What am I going to do with that? Uncook it first!'],
            player => [Mood.confused, 'Errr... Uncook it?'],
            bob => [Mood.angry, "You heard me! There's the cold fire, by the trees, now get uncooking!"],
        ]);
    } else if (is([DISLIKED.raw]) && takeOne(player, DISLIKED.raw)) {
        slavery.wanted++;
        void talks(player, [
            bob => [Mood.angry, 'What was this? That was absolutely disgusting!'],
            bob => [Mood.angry, "Don't you know what kind of fish I like? Talk to my other servants for some advice."],
            text => 'Evil Bob seems more attentive of you.',
        ]);
    } else if (is([LIKED.raw]) && takeOne(player, LIKED.raw)) {
        slavery.wanted--;
        if (slavery.wanted > 0) {
            // The next has to be found again
            slavery.shore = anyShore();
            void talks(player, [
                bob => [Mood.happy, "Mmm, mmm... that's delicious."],
                bob => [Mood.neutral, 'Now get me another one, you no good human!'],
                text => 'Evil Bob seems slightly less attentive of you.',
            ]);
            return;
        }
        // Whether they hear him out or not
        slavery.asleep = true;
        void talks(player, [
            bob => [Mood.asleep, "Mmm, mmm... that's... mmm... delicious..."],
            bob => [Mood.asleep, 'Now, let me take... a little... catnap...'],
        ]).then(() => bob.exists && bob.say('ZZZzzz'));
    } else {
        void talks(player, [bob => [Mood.angry, 'What am I to do with that? Catch me some fish, puny human!']]);
    }
};

const fishes: objectInteractionActionHandler = async ({ player, position }) => {
    const slavery = slaveryOf(player);
    if (!slavery) {
        return;
    }
    if (!player.inventory.has(gameId(NET))) {
        await catches(player, 'You need a fishing net to fish here, perhaps you can find one on the island somewhere.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You can't carry any more fish.");
        return;
    }
    if (!slavery.isShown) {
        await catches(
            player,
            "You don't know if this is a good place to go fishing. Perhaps you should ask someone, like one of the human servants.",
        );
        return;
    }
    player.sendMessage('You cast out your net...');
    player.playAnimation(Seq.NETS);
    player.playSound('rs:sound/net');
    try {
        await player.tickQueue.requestTicks({ ticks: CATCH_TICKS, type: QueueType.WEAK });
    } catch {
        // They did something else
        return;
    }
    // They are shown one catch at a time
    slavery.isShown = false;
    const { caught } = SHORES[slavery.shore].isHere(position.x, position.y) ? LIKED : DISLIKED;
    player.stopAnimation();
    player.giveItem(gameId(caught));
    await dialogue([player], [item => [caught, "You catch a... what is this?? Is this a fish?? And... it's cooked already??"]]);
};

const uncooks = (player: Player, itemId: number): void => {
    const kind = [LIKED, DISLIKED].find(({ caught }) => gameId(caught) === itemId);
    if (kind && takeOne(player, kind.caught)) {
        player.playAnimation(Seq.UNCOOKS);
        player.playSound('rs:sound/uncooking');
        player.giveItem(gameId(kind.raw));
    }
};

const goesOut: objectInteractionActionHandler = ({ player }) => {
    const slavery = slaveryOf(player);
    if (slavery?.asleep) {
        leaves.does(player, KEY, undefined);
    } else if (slavery) {
        void talks(player, [bob => [Mood.evillaugh, `I will never let you go, ${player.displayName}!`]]);
    }
};

export default {
    pluginId: 'rs:random_event_evil_bob',
    hooks: [
        ...[
            { npcs: ISLANDER, handler: talksToBob },
            { npcs: SERVANTS, handler: asksServant },
        ].map(({ npcs, handler }) => ({
            type: 'npc_interaction' as const,
            npcs,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler,
        })),
        { type: 'item_on_npc', npcs: ISLANDER, walkTo: true, handler: feeds },
        { type: 'object_interaction', objectIds: 'rs:object/8986', options: 'net', walkTo: true, handler: fishes },
        {
            type: 'item_on_object',
            objectIds: 'rs:object/8985',
            itemIds: CAUGHT,
            walkTo: true,
            handler: ({ player, item }) => uncooks(player, item.itemId),
        },
        { type: 'object_interaction', objectIds: 'rs:object/8987', options: 'enter', walkTo: true, handler: goesOut },
        {
            type: 'item_interaction',
            itemIds: CAUGHT,
            options: 'eat',
            // Before the eating of everything else
            priority: 20,
            handler: ({ player }) => void catches(player, "It looks vile and smells even worse. You're not eating that!"),
        },
    ],
} satisfies ContentPlugin;
