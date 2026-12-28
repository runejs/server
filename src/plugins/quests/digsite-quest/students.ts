import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { CRACKED_SAMPLE, type Colour, LOST, Stage, carries, stageOf, stateOf, update } from './stages';

/**
 * The three kinds of student, by the colours their configs put on them: student1.rs2, student3.rs2 and student2.rs2. What each knows for every exam the
 * examiner asks for (exams.ts), and he offers no answer that nobody has told.
 *
 * UNVERIFIED (MF-200): that she wants an opal that is cut. So by Lost City and the RuneScape wiki's guide of 31 December 2006; tip.it, August 2006, says "an
 * Opal". A film would settle it.
 */
export const STUDENTS: Record<Colour, string> = { green: 'rs:student', orange: 'rs:student:616', purple: 'rs:student:617' };
const colourOf = (key: string): Colour => (Object.keys(STUDENTS) as Colour[]).find(colour => STUDENTS[colour] === key)!;

const OPAL = 'rs:opal';

const HELLO = player => [Mood.happy, `Hello there.`];
const CAN_YOU_HELP = player => [Mood.neutral, `Can you help me with the Earth Sciences exams at all?`];
const HOW_IS_IT = student => [Mood.happy, `How's it going?`];

interface Words {
    /** Nothing of the quest in it: before the exams, and after. */
    everyday: DialogueTree;
    asks: DialogueTree;
    waits: DialogueTree;
    /** With the thing brought back, before the answer. */
    greets: DialogueTree;
    thanks: DialogueTree;
    /** Asked again, up to the answer. */
    again: DialogueTree;
    answers: Record<number, string>;
    remembers: Record<number, DialogueTree>;
    cracked: DialogueTree;
}
const alwaysSays = (says: string) => {
    const line: DialogueTree = [player => [Mood.happy, says]];
    return { [Stage.firstExam]: line, [Stage.secondExam]: line, [Stage.thirdExam]: line };
};

const WORDS: Record<Colour, Words> = {
    green: {
        everyday: [
            HELLO,
            student => [Mood.happy, `Oh, hi. I'm studying hard for an exam.`],
            player => [Mood.neutral, `What exam is that?`],
            student => [Mood.neutral, `It's the Earth Sciences exam.`],
            player => [Mood.confused, `Interesting....`],
        ],
        asks: [
            HELLO,
            CAN_YOU_HELP,
            student => [Mood.neutral, `Well... Maybe I will if you help me with something.`],
            player => [Mood.neutral, `What's that?`],
            student => [Mood.sad, `I have lost my recent good find.`],
            player => [Mood.neutral, `What does it look like?`],
            student => [Mood.confused, `Err... Like an animal skull!`],
            player => [
                Mood.confused,
                `Well, that's not too helpful, there are lots of those around here; can you remember where you last had it?`,
            ],
            student => [Mood.sad, `It was around here for sure. Maybe someone picked it up?`],
            player => [Mood.happy, `Okay, I'll have a look for you.`],
        ],
        waits: [
            HELLO,
            player => [Mood.happy, `How's the study going?`],
            student => [Mood.neutral, `Very well thanks. Have you found my animal skull yet?`],
            player => [Mood.happy, `No sorry, not yet.`],
            student => [Mood.neutral, `Oh well, I am sure it's been picked up. Couldn't you try looking through some pockets?`],
        ],
        greets: [HELLO, player => [Mood.happy, `Is this your animal skull?`]],
        thanks: [
            student => [Mood.happy, `Oh wow! You've found it! Thank you so much. I'll be glad to tell you what I know about the exam.`],
        ],
        again: [
            HELLO,
            student => [Mood.neutral, `How's it going?`],
            player => [Mood.happy, `I need more help with the exam.`],
            student => [Mood.happy, `Well ok, this is what I have learned since I last spoke to you...`],
        ],
        answers: {
            [Stage.firstExam]: `The study of Earth Sciences is: The study of the earth, its contents and history.`,
            [Stage.secondExam]: `Correct rock pick usage: Always handle with care; strike the rock cleanly on its cleaving point.`,
            [Stage.thirdExam]: `Specimen brush use: Brush carefully and slowly using short strokes.`,
        },
        remembers: {
            ...alwaysSays(`Okay, I'll remember that.`),
            [Stage.thirdExam]: [player => [Mood.happy, `Okay, I'll remember that. Thanks for all your help.`]],
        },
        cracked: [player => [Mood.quiz, `Is this yours?`], student => [Mood.sad, `This? Oh no....`]],
    },
    orange: {
        everyday: [
            HELLO,
            student => [Mood.happy, `Hello there; as you can see I am a student.`],
            player => [Mood.quiz, `What are you doing here?`],
            student => [Mood.happy, `Oh, I'm studying for the Earth Sciences exam.`],
            player => [Mood.confused, `Interesting... Perhaps I should study it as well.`],
        ],
        asks: [
            HELLO,
            CAN_YOU_HELP,
            student => [Mood.sad, `I can't do anything unless I find my special cup.`],
            player => [Mood.quiz, `Your what?`],
            student => [Mood.neutral, `My special cup. I won it for a particularly good find last month.`],
            player => [Mood.quiz, `Oh, right. So if I find it you'll help me?`],
            student => [Mood.happy, `I sure will!`],
            player => [Mood.neutral, `Any ideas where it may be?`],
            student => [Mood.confused, `All I remember is that I was working near the tents when I lost it.`],
            player => [Mood.happy, `Okay, I'll see what I can do.`],
        ],
        waits: [
            HELLO,
            player => [Mood.neutral, `How's the study going?`],
            student => [Mood.neutral, `I'm getting there. Have you found my special cup yet?`],
            player => [Mood.sad, `No sorry, not yet.`],
            student => [Mood.sad, `Oh dear, I hope it didn't fall into the stream; I might never find it again.`],
        ],
        greets: [HELLO, player => [Mood.happy, `Look what I found!`]],
        thanks: [student => [Mood.happy, `Excellent! I'm so happy. Let me now help you with your exams...`]],
        again: [
            HELLO,
            HOW_IS_IT,
            player => [Mood.neutral, `There are more exam questions I'm stuck on.`],
            student => [Mood.happy, `Hey, I'll tell you what I've learned. That may help.`],
        ],
        answers: {
            [Stage.firstExam]: `The people eligible to use the digsite are: All that have passed the appropriate Earth Sciences exams.`,
            [Stage.secondExam]: `Correct sample transportation: Samples taken in rough form; kept only in sealed containers.`,
            [Stage.thirdExam]: `The proper technique for handling bones is: Handle bones carefully and keep them away from other samples.`,
        },
        remembers: alwaysSays(`Thanks for the information.`),
        cracked: [player => [Mood.quiz, `Is this yours?`], student => [Mood.quiz, `This broken rock? I hope not!`]],
    },
    purple: {
        everyday: [
            HELLO,
            student => [Mood.happy, `Hi there. I'm studying for the Earth Sciences exam.`],
            player => [Mood.happy, `Interesting... This exam seems to be a popular one!`],
        ],
        asks: [
            CAN_YOU_HELP,
            student => [Mood.neutral, `I can if you help me...`],
            player => [Mood.quiz, `How can I do that?`],
            student => [Mood.sad, `I have lost my teddy bear. He was my lucky mascot.`],
            player => [Mood.neutral, `Do you know where you dropped him?`],
            student => [
                Mood.quiz,
                `Well, I was doing a lot of walking that day... Oh yes, that's right - we were studying ceramics in fact, near the edge of the digsite.`,
            ],
            student => [Mood.neutral, `I found some pottery that seemed to match the design on those large urns.`],
            student => [
                Mood.sad,
                `I was in the process of checking this out, and when we got back to the centre my lucky mascot had gone!`,
            ],
            player => [Mood.neutral, `Leave it to me, I'll find it.`],
            student => [Mood.happy, `Oh great! Thanks!`],
        ],
        waits: [
            player => [Mood.happy, `How's the study going?`],
            student => [Mood.neutral, `Very well thanks. Have you found my lucky mascot yet?`],
            player => [Mood.sad, `No sorry, not yet.`],
            student => [Mood.confused, `I'm sure it's just outside the digsite somewhere...`],
        ],
        greets: [player => [Mood.happy, `Guess what I found.`]],
        thanks: [student => [Mood.happy, `Hey! My lucky mascot! Thanks ever so much. Let me help you with those questions now.`]],
        again: [
            HOW_IS_IT,
            player => [Mood.confused, `I am stuck on some more exam questions.`],
            student => [Mood.happy, `Okay, I'll tell you my latest notes...`],
        ],
        answers: {
            [Stage.firstExam]: `The proper health and safety points are: Leather gloves and boots to be worn at all times; proper tools must be used.`,
            [Stage.secondExam]: `Finds handling: Finds must be carefully handled, and gloves worn.`,
            [Stage.thirdExam]: `Sample preparation: Samples cleaned, and carried only in specimen jars.`,
        },
        remembers: alwaysSays(`Great, thanks for your advice.`),
        cracked: [student => [Mood.angry, `Uh? That's not mine!`]],
    },
};

/** Her price for the last exam, once more than a lost thing. */
const WANTS_OPAL: DialogueTree = [
    HELLO,
    student => [Mood.confused, `What, you want more help?`],
    player => [Mood.neutral, `Err... Yes please!`],
    student => [Mood.shifty, `Well... It's going to cost you...`],
    player => [Mood.bored, `Oh, well how much?`],
    student => [
        Mood.happy,
        `I'll tell you what I would like: a precious stone. I don't find many of them. My favourites are opals; they are beautiful.`,
    ],
    student => [Mood.happy, `Just like me! Tee hee hee!`],
    player => [Mood.confused, `Err... OK I'll see what I can do, but I'm not sure where I'd get one.`],
    student => [Mood.happy, `Well, I have seen people get them from panning occasionally.`],
    player => [Mood.happy, `OK, I'll see what I can turn up for you.`],
];
const ASKS_FOR_OPAL: DialogueTree = [HELLO, student => [Mood.happy, `Oh, hi again. Did you bring me the opal?`]];
const NO_OPAL: DialogueTree = [
    player => [Mood.sad, `I haven't found one yet.`],
    student => [
        Mood.neutral,
        `Oh well, tell me when you do. Remember that they can be found around the digsite; perhaps try panning the river.`,
    ],
];
const HERE_IS_OPAL = player => [Mood.happy, `Would an opal look like this by any chance?`];
const HAS_OPAL: DialogueTree = [
    student => [
        Mood.happy,
        `Wow, great, you've found one. This will look beautiful set in my necklace. Thanks for that; now I'll tell you what I know...`,
    ],
];

const marks = (player: Player, list: 'asked' | 'told', colour: Colour) =>
    execute(() => {
        const before = stateOf(player)[list];
        if (!before.includes(colour)) {
            update(player, { [list]: [...before, colour] });
        }
    });

const answers = (player: Player, colour: Colour): DialogueTree => {
    const exam = stageOf(player);
    const { answers, remembers } = WORDS[colour];
    return [marks(player, 'told', colour), student => [Mood.neutral, answers[exam]], ...remembers[exam]];
};
const brings = (player: Player, colour: Colour): DialogueTree => [
    execute(() => takeExactly(player, [LOST[colour], 1])),
    marks(player, 'told', colour),
    ...WORDS[colour].thanks,
    ...answers(player, colour),
];
const bringsOpal = (player: Player): DialogueTree => [
    HERE_IS_OPAL,
    execute(() => takeExactly(player, [OPAL, 1])),
    marks(player, 'told', 'purple'),
    ...HAS_OPAL,
    ...answers(player, 'purple'),
];

const talk = (player: Player, colour: Colour): DialogueTree => {
    const stage = stageOf(player);
    const { asked, told } = stateOf(player);
    const words = WORDS[colour];
    if (stage < Stage.firstExam || stage > Stage.thirdExam) {
        return words.everyday;
    }
    if (told.includes(colour)) {
        return [...(stage === Stage.thirdExam && colour === 'purple' ? [HELLO] : []), ...words.again, ...answers(player, colour)];
    }
    if (stage === Stage.firstExam) {
        if (!asked.includes(colour)) {
            return [...words.asks, marks(player, 'asked', colour)];
        }
        return carries(player, LOST[colour]) ? [...words.greets, ...brings(player, colour)] : words.waits;
    }
    if (stage === Stage.thirdExam && colour === 'purple') {
        if (!asked.includes(colour)) {
            return [...WANTS_OPAL, marks(player, 'asked', colour)];
        }
        return [...ASKS_FOR_OPAL, ...(carries(player, OPAL) ? bringsOpal(player) : NO_OPAL)];
    }
    return [...words.again, ...answers(player, colour)];
};

/** What there is an answer to when it is held out to a student. */
export const ON_STUDENTS = [CRACKED_SAMPLE, ...Object.values(LOST)];

export const talkToStudent = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'student' }], talk(player, colourOf(npc.key)));
};

/** The lost thing held out to them, or a rock that is nobody's. */
export const usesOnStudent = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const colour = colourOf(npc.key);
    const used = findItem(item.itemId)?.key;
    const wants = stageOf(player) === Stage.firstExam && used === LOST[colour];
    if (used === CRACKED_SAMPLE) {
        await dialogue([player, { npc, key: 'student' }], WORDS[colour].cracked);
    } else if (wants && !stateOf(player).told.includes(colour)) {
        await dialogue([player, { npc, key: 'student' }], [...WORDS[colour].greets.slice(-1), ...brings(player, colour)]);
    } else {
        player.sendMessage(NOTHING_INTERESTING);
    }
};
