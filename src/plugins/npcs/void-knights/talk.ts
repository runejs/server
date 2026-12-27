import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What the Void Knights and their squires say of themselves: the OSRS wiki's Transcript:Void Knight and Transcript:Squire (Void Knights),
 * alike but for who is asked. "Launchers" is Jagex's.
 *
 * UNVERIFIED (PC-3): the words, today's, and the faces, which no source gives. A film of 2006 of the talk would settle them.
 */
const face = Mood.neutral;

const says =
    (line: string): DialogueTree[number] =>
    player => [face, line];
const ends = (line: string): DialogueTree => [says(line)];

const HELP: DialogueTree = [
    says(`How can I help?`),
    knight => [
        face,
        `We send launchers from our outpost to the nearby islands. If you go and wait in the lander there that'd really help.`,
    ],
];

const GIELINOR: DialogueTree = [
    says(`What's 'Gielinor'?`),
    knight => [face, `It is the name that Guthix gave to this world, so we honour him with its use.`],
];

const BREACHES = `Recently there have been breaches into our realm from somewhere else, and strange creatures have been pouring through. We can't let that happen, and we'd be very grateful if you'd help us.`;

const WORK: DialogueTree = [
    says(`What kind of work?`),
    knight => [
        face,
        `Ah well you see we try to keep Gielinor as Guthix intended, it's very challenging. Actually we've been having some problems recently, maybe you could help us?`,
    ],
    options => [
        `Yeah ok, what's the problem?`,
        [
            says(`Yeah ok, what's the problem?`),
            knight => [
                face,
                `Well the order has become quite diminished over the years, it's a very long process to learn the skills of a Void Knight. ${BREACHES}`,
            ],
            options => [`How can I help?`, HELP, `Sorry, but I can't.`, ends(`Sorry, but I can't.`)],
        ],
        `What's 'Gielinor'?`,
        GIELINOR,
        `I'd rather not, sorry.`,
        ends(`I'd rather not, sorry.`),
    ],
];

const JOIN_OR_WORK = [
    `Wow, can I join?`,
    [
        says(`Wow, can I join?`),
        knight => [face, `Entry is strictly invite only, however we do need help continuing Guthix's work.`],
        options => [`What kind of work?`, WORK, `Good luck with that.`, ends(`Good luck with that.`)],
    ],
    `What kind of work?`,
    WORK,
    `What's 'Gielinor'?`,
    GIELINOR,
    `Uh huh, sure.`,
    ends(`Uh huh, sure.`),
] satisfies (string | DialogueTree)[];

const WHO_IS_THE_KNIGHT: DialogueTree = [
    says(`Who are you?`),
    knight => [face, `I'm a Void Knight, one of the order of Guthix. We are warriors of balance who do Guthix's work here in Gielinor.`],
    options => JOIN_OR_WORK,
];

const WHO_IS_THE_SQUIRE: DialogueTree = [
    says(`Who are you?`),
    knight => [face, `I'm a Squire for the Void Knights.`],
    says(`The who?`),
    knight => [face, `The Void Knights, they are great warriors of balance who do Guthix's work here in Gielinor.`],
    options => JOIN_OR_WORK,
];

/** Who lives at the outpost; only the squires are asked about training. */
const place = (squire: boolean): DialogueTree => [
    says(`What is this place?`),
    knight => [face, `This is our outpost. From here we send launches out to the nearby islands to beat back the invaders.`],
    options => [
        `What invaders?`,
        [
            says(`What invaders?`),
            knight => [face, BREACHES],
            options => [`How can I help?`, HELP, `Sorry, but I can't.`, ends(`Sorry, but I can't.`)],
        ],
        `How can I help?`,
        HELP,
        `Good luck with that.`,
        ends(`Good luck with that.`),
        ...(squire
            ? [
                  `Can you exchange my Commendation points for training?`,
                  [
                      knight => [
                          face,
                          `Sorry, you'll need to speak to one of the Knights about that. I'm just a humble squire with years of training still to undergo!`,
                      ],
                      says(`Alright, good luck with that.`),
                  ] satisfies DialogueTree,
              ]
            : []),
    ],
];

const greeting = (choices: Record<string, DialogueTree>): DialogueTree => [
    knight => [face, `Hi, how can I help you?`],
    options => [...Object.entries(choices).flat(), `I'm fine thanks.`, ends(`I'm fine thanks.`)],
];

export const VOID_KNIGHT_TALK = greeting({ [`Who are you?`]: WHO_IS_THE_KNIGHT, [`What is this place?`]: place(false) });
export const OUTPOST_SQUIRE_TALK = greeting({ [`Who are you?`]: WHO_IS_THE_SQUIRE, [`What is this place?`]: place(true) });

/** The wiki's Transcript:Squire (Void Knights general store), the archery store's and the magic store's, which are alike. */
export const SHOP_SQUIRE_TALK = (shop: DialogueTree): DialogueTree => [
    keeper => [face, `Hi, how can I help you?`],
    options => [`What do you have for sale?`, shop, `I'm fine thanks.`, ends(`I'm fine thanks.`)],
];

/** A squire with something of their own to be asked about. */
export const voidKnightsSquireTalk = (choices: Record<string, DialogueTree>): DialogueTree =>
    greeting({ [`Who are you?`]: WHO_IS_THE_SQUIRE, ...choices });
