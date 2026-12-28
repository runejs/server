import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { setDarkness } from '@engine/interface/fade';
import { tabIndex } from '@engine/interface/interface-state';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { STANDARD_LOOK, type TeleportLook } from '@plugins/buttons/magic-teleports.plugin';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import * as data from '../../../data/config/random-events.json';
import { addRandomEvent } from './core/events';
import { Gesture, gesture } from './core/manners';
import { oneOf } from './core/rewards';
import { type Gift, type Stay, owes, roomEvent, stayIn } from './core/rooms';
import { appears, tileBeside, whileThere } from './core/visitors';

/**
 * The prison of ScapeRune, where Evil Bob leaves the player with Prison Pete: a lever shows an animal made of balloons, popping one of
 * its kind gives the right key, and any other a wrong one. Three right ones and the way out is open (tip.it, 31 October 2006).
 *
 * What is said there, what a player cries as they are taken, the black screen on the way out and the tabs they keep are on films of 13 July
 * and 21 November 2006 (A3Yc6gQjo1I, fGR35_ydiFU), with other players in the same prison. Its ticks are recorded in OSRS (555 and
 * 4067). The prison and its animals are the cache's, and so are the pictures: each is the model of its animal once more.
 *
 * UNVERIFIED (MR-68): what he says of the lever, of a wrong key and to one who dawdles, which is OSRS's; that a wrong key costs only
 * itself; and how much he gives and how often. That it is coins, noted uncut gems, runes, a kebab or unidentified herbs is Zybez's
 * (14 August 2006); the amounts and odds are the OSRS wiki's of 5,656 rewards, without its arrowtips, which Zybez does not have.
 */
const KEY = 'prison pete';
const PETE = 'rs:prison_pete';
const PRISON_KEY = 'rs:prison_key:6966';
const LEVER = 'rs:object/10817';
const DOORS = ['rs:object/10818', 'rs:object/10819'] as const;

const WINDOW = 273;
const PICTURE = 3;
/** The animals and their pictures in the window. */
const ANIMALS: Record<string, number> = {
    'rs:balloon_animal': 10749,
    'rs:balloon_animal:3120': 10750,
    'rs:balloon_animal:3121': 10751,
    'rs:balloon_animal:3122': 10752,
};
const KINDS = Object.keys(ANIMALS);
const ROAMS = 5;
const MENAGERIE: [npc: string, x: number, y: number][] = [
    ['rs:balloon_animal', 2091, 4425],
    ['rs:balloon_animal', 2095, 4429],
    ['rs:balloon_animal', 2100, 4433],
    ['rs:balloon_animal', 2103, 4427],
    ['rs:balloon_animal', 2104, 4424],
    ['rs:balloon_animal:3120', 2093, 4427],
    ['rs:balloon_animal:3120', 2095, 4435],
    ['rs:balloon_animal:3120', 2096, 4425],
    ['rs:balloon_animal:3120', 2096, 4426],
    ['rs:balloon_animal:3120', 2101, 4427],
    ['rs:balloon_animal:3121', 2091, 4429],
    ['rs:balloon_animal:3121', 2093, 4433],
    ['rs:balloon_animal:3121', 2099, 4430],
    ['rs:balloon_animal:3121', 2104, 4433],
    ['rs:balloon_animal:3122', 2093, 4430],
    ['rs:balloon_animal:3122', 2097, 4428],
    ['rs:balloon_animal:3122', 2100, 4425],
    ['rs:balloon_animal:3122', 2102, 4429],
];

/** The energy barriers across the way out. The varbit has each player's own client show those that are left to them. */
const BARRIERS = 3;
const BARRIERS_GONE = 1547;
/** As near as anyone gets to them: they are there for others still. */
const WAY_OUT_X = 2086;
const WAY_OUT_TICKS = 7;
/** The darkest the screen gets. */
const BLACK = 4;
const FREEDOM = 'rs:jingle_150';
/** "Wrong Key!", its sister, made after the same song. UNVERIFIED (MT-91): the tick, that of his words: no wrong key is recorded. */
const WRONG_KEY = 'rs:jingle_149';

const Seq = { PULLS: 798, LEVER: 450, POPS: 794, PICKS_UP: 827, TRIES_KEY: { id: 881, delay: 15 } };
/** teleport_reverse, where Evil Bob's island has the spells' own sound. */
const SWEEPS: TeleportLook = { ...STANDARD_LOOK, sound: player => player.playSound('rs:sound/teleport_reverse') };
const SPEAKS_AFTER = 3;
const GOES = { graphic: 188, height: 124 };
const BURSTS = { graphic: 524, sound: 'rs:sound/burst', radius: 10 };

interface Sentence {
    /** The animal the lever has shown, until a key has been tried. */
    shown?: string;
    pulled: boolean;
    /** The key they carry fits. */
    keyFits: boolean;
    opened: number;
    /** Pete is trying a key. */
    busy: boolean;
}
const sentences = new WeakMap<Stay, Sentence>();
const sentenceOf = (player: Player): Sentence | undefined => {
    const stay = stayIn(player, KEY);
    return stay && sentences.get(stay);
};

const talks = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: PETE, key: 'pete' }], tree);

const HOW_TO: DialogueTree = [
    player => [Mood.quiz, 'How do I get out of here?'],
    pete => [
        Mood.sad,
        'Some of these balloon animals have keys in them, and if you pull the big lever it tells you which shape animal contains the correct key, but I can never find it.',
    ],
    pete => [Mood.sad, "Bring me any keys you get, and I'll try them on the doors."],
];
const COME_ON: DialogueTree = [
    pete => [Mood.happy, "Come on, we should leave before Evil Bob comes back! You go first; I'll follow along."],
];
const BRING_KEY: DialogueTree = [pete => [Mood.happy, "Hey, bring me that key you've got! I wanna get out of here!"]];

const { gifts, outOf } = data.prisonPete;

/** What he gives, by the roll. */
export const presentFor = (roll: number): Item => {
    let left = roll;
    for (const { item, least, most, weight } of gifts) {
        left -= weight;
        if (left < 0) {
            return { itemId: gameId(item), amount: randomBetween(least, most) };
        }
    }
    throw new Error(`The presents add up to less than ${roll + 1}.`);
};

/**
 * He is there as they are back, and speaks three ticks later. He gives as his box closes, whichever way it does, or as they log out before
 * it has, and is gone in the same tick (OSRS, rsprox 555 ticks 6175 to 6181 and 4067 ticks 5188 to 5193; on the film of 13 July 2006 the
 * pack has it only after his box).
 */
const givesPresent: Gift = player => {
    const gives = owes(player, back => giveOrDrop(back, presentFor(randomBetween(0, outOf - 1))));
    const beside = tileBeside(player);
    if (!beside) {
        gives();
        return;
    }
    whileThere(
        appears(player, beside, PETE, false).then(async visit => {
            visit.over = true;
            visit.done = true;
            const { npc } = visit;
            try {
                await activeWorld.ticks(SPEAKS_AFTER);
                gesture(npc, Gesture.wave);
                await talks(player, [pete => [Mood.happy, 'Thanks a lot for your help! Here, have a present!']]);
            } finally {
                gives();
            }
            npc.instance.playGraphic(npc.position.copy(), GOES.graphic, GOES.height);
            npc.despawn();
            if (!player.hasLeft) {
                await talks(player, [player => [Mood.happy, 'Thanks! See you around!']]);
            }
        }),
    );
};

/** Out past where the barriers were, a step every other tick, into the dark, with nothing to be done about it. */
const escapes = async (stay: Stay): Promise<void> => {
    const { player } = stay;
    const hold = player.lock.hold('cutscene');
    try {
        player.walkingQueue.clear();
        player.sendMessage('You quickly escape the prison with Pete...');
        player.music.jingle(FREEDOM);
        for (let tick = 0; tick < WAY_OUT_TICKS; tick++) {
            if (tick % 2 === 0) {
                player.walkingQueue.stepOnto(new Position(player.position.x - 1, player.position.y, 0));
            }
            const dark = tick - (WAY_OUT_TICKS - 1 - BLACK);
            if (dark >= 1) {
                setDarkness(player, dark as 1 | 2 | 3 | 4);
            }
            await stay.ticks(1);
        }
        player.sendMessage(['', 'Welcome back to RuneScape.']);
    } finally {
        setDarkness(player, 0);
        hold.release();
    }
};

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: 'rs:evil_bob', says: () => 'Meow!', sound: 'rs:sound/cat_attack', cry: 'Aaaarrrrgh!', sweeps: SWEEPS },
        lands: new Position(2089, 4429, 0),
        shared: true,
        bounds: { x: 2076, y: 4419, w: 34, h: 21, level: 0 },
        cast: [
            { npc: PETE, at: new Position(2089, 4428, 0), face: 'NORTH' },
            ...MENAGERIE.map(([npc, x, y]) => ({ npc, at: new Position(x, y, 0), face: 'SOUTH' as const, roams: ROAMS })),
        ],
        // The spells alone are gone, and there again soon after they are home (the film of 13 July 2006, A3Yc6gQjo1I)
        shuts: [tabIndex.spells],
        takenBack: [PRISON_KEY],
        // OSRS, rsprox 555 tick 6023 and 4067 tick 5051
        beginsAfter: 0,
        landsInSilence: true,
        plays: async stay => {
            const { player } = stay;
            const sentence: Sentence = { pulled: false, keyFits: false, opened: 0, busy: false };
            sentences.set(stay, sentence);
            setVarbit(player, BARRIERS_GONE, 0);
            player.sendMessage(['', 'Welcome to ScapeRune.']);
            while (sentence.opened < BARRIERS || player.position.x > WAY_OUT_X) {
                await stay.ticks(1);
            }
            await escapes(stay);
            setVarbit(player, BARRIERS_GONE, 0);
            return givesPresent;
        },
        backInSilence: true,
        // His own way of giving
        givesAtOnce: true,
    }),
);

/** What he says to one who should be about something else; undefined when there is nothing to say. */
const objection = (player: Player, { opened }: Sentence): DialogueTree | undefined => {
    if (opened === BARRIERS) {
        return COME_ON;
    }
    return player.inventory.has(gameId(PRISON_KEY)) ? BRING_KEY : undefined;
};

const pulls: objectInteractionActionHandler = async ({ player, object }) => {
    const stay = stayIn(player, KEY);
    const sentence = sentenceOf(player);
    if (!stay || !sentence) {
        return;
    }
    const objects = objection(player, sentence);
    if (objects) {
        await talks(player, objects);
        return;
    }
    if (!sentence.pulled) {
        sentence.pulled = true;
        await talks(player, [
            pete => [
                Mood.happy,
                "That's right, pull it. Then remember what kind of animal shape you see. That's the animal that contains the right key.",
            ],
        ]);
    }
    player.playAnimation(Seq.PULLS);
    player.instance.animateGameObject(object, Seq.LEVER);
    player.playSound('rs:sound/lever');
    try {
        await player.delayManager.applyDelay(2);
    } catch {
        return;
    }
    sentence.shown ??= oneOf(KINDS);
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    player.outgoingPackets.updateWidgetModel1(WINDOW, PICTURE, ANIMALS[sentence.shown]);
};

const pops: npcInteractionActionHandler = async ({ player, npc }) => {
    const stay = stayIn(player, KEY);
    const sentence = sentenceOf(player);
    if (!stay || !sentence) {
        return;
    }
    const objects = objection(player, sentence);
    if (objects) {
        await talks(player, objects);
        return;
    }
    if (!sentence.shown) {
        await talks(player, [pete => [Mood.angry, "You're meant to pull the lever to find out which sort of animal to pop!"]]);
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to hold that item.");
        return;
    }
    const { key: kind, position } = npc;
    const at = position.copy();
    const home = npc.initialPosition.copy();
    player.playAnimation(Seq.POPS);
    try {
        await player.delayManager.applyDelay(1);
        if (!npc.exists) {
            // Somebody else was there first
            return;
        }
        npc.despawn();
        player.instance.playGraphic(at, BURSTS.graphic);
        activeWorld.playLocationSound(at, player.instance.instanceId, BURSTS.sound, 1, BURSTS.radius, BURSTS.radius);
        await player.delayManager.applyDelay(1);
    } catch {
        return;
    }
    sentence.keyFits = kind === sentence.shown;
    player.playAnimation(Seq.PICKS_UP);
    player.playSound('rs:sound/pick2', 1, 30);
    player.giveItem(gameId(PRISON_KEY));
    void stay.adds(kind, home, 'SOUTH', ROAMS);
    await talks(player, [pete => [Mood.happy, "Great, now you've got a key! Bring it to me so I can try it on the doors."]]);
};

/** He tries the key they carry. */
const triesKey = async (stay: Stay, sentence: Sentence, pete: Npc): Promise<void> => {
    const { player } = stay;
    if (sentence.busy || player.removeFirstItem(gameId(PRISON_KEY)) === -1) {
        return;
    }
    sentence.busy = true;
    const { keyFits } = sentence;
    sentence.shown = undefined;
    await stay.until(talks(player, [pete => [Mood.happy, "Ooh, thanks! I'll see if it's the right one..."]]));
    await stay.ticks(1);
    pete.playAnimation(Seq.TRIES_KEY);
    await stay.ticks(2);
    sentence.busy = false;
    if (!keyFits) {
        player.music.jingle(WRONG_KEY);
        await talks(player, [
            pete => [
                Mood.sad,
                "Aww, that was the wrong key! You must have popped the wrong sort of animal. Try the big lever again - it'll tell you which animal to pop.",
            ],
        ]);
        return;
    }
    player.playSound('rs:sound/locked');
    sentence.opened++;
    setVarbit(player, BARRIERS_GONE, sentence.opened);
    await talks(
        player,
        sentence.opened < BARRIERS
            ? [pete => [Mood.happy, "Hooray - you got the right one! Now pull the lever again and let's get the next portal unlocked!"]]
            : [
                  pete => [Mood.happy, "You did it - you got all the keys right! THANK YOU! YOU'RE MY FRIEND FOREVER!"],
                  player => [Mood.happy, "Let's get out of here before that cat notices."],
              ],
    );
};

const meets = (player: Player, npc: Npc): void => {
    const stay = stayIn(player, KEY);
    const sentence = sentenceOf(player);
    if (!stay || !sentence) {
        void talks(player, [pete => [Mood.happy, "Don't mind me, I was just leaving..."]]);
        return;
    }
    if (sentence.opened === BARRIERS) {
        void talks(player, COME_ON);
        return;
    }
    if (player.inventory.has(gameId(PRISON_KEY))) {
        // It ends with the stay
        triesKey(stay, sentence, npc).catch(() => undefined);
        return;
    }
    void talks(player, [
        options =>
            titled('What would you like to say?', [
                'What is this place?',
                [
                    player => [Mood.quiz, 'What is this place?'],
                    pete => [Mood.sad, "Don't you remember? This is ScapeRune's prison - Evil Bob caught you and brought you here."],
                    player => [Mood.angry, 'What gives him the right to lock me up? I demand to see a lawyer! I know my rights!'],
                    pete => [Mood.sad, "Evil Bob doesn't care about people's rights. He's cruel and utterly merciless. He's a cat."],
                    ...HOW_TO,
                ],
                'How do I get out of here?',
                HOW_TO,
            ]),
    ]);
};

/** "Return" on the key: straight to him with it. */
const returnsKey = ({ player }: { player: Player }): void => {
    const stay = stayIn(player, KEY);
    const pete = stay?.host;
    if (pete) {
        player.interact({ target: { kind: 'actor', actor: pete }, run: () => meets(player, pete) });
    }
};

export default {
    pluginId: 'rs:random_event_prison_pete',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: PETE,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: ({ player, npc }) => meets(player, npc),
        },
        { type: 'npc_interaction', npcs: KINDS, options: 'pop', walkTo: true, handler: pops },
        { type: 'item_on_npc', npcs: PETE, itemIds: PRISON_KEY, walkTo: true, handler: ({ player, npc }) => meets(player, npc) },
        { type: 'item_interaction', itemIds: PRISON_KEY, options: 'return', handler: returnsKey },
        { type: 'object_interaction', objectIds: LEVER, options: 'pull', walkTo: true, handler: pulls },
        {
            type: 'object_interaction',
            objectIds: [...DOORS],
            options: 'open',
            walkTo: true,
            handler: ({ player }) => void talks(player, [pete => [Mood.angry, "Oi! we'll be using the exit that's over here."]]),
        },
    ],
} satisfies ContentPlugin;
