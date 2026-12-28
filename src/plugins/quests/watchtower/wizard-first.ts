import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, reaches } from './stages';
import { ARMOUR, DAGGER, EYE_PATCH, NAILS, ROBE, holds } from './things';

/** The wizard until he knows who took his crystals: watchtower_wizard.rs2. */
const asks = (player: Player): DialogueTree => [
    player => [Mood.neutral, `So how come the spell doesn't work?`],
    npc => [Mood.sad, `The crystals! The crystals have been taken!`],
    player => [Mood.quiz, `Taken?`],
    npc => [Mood.angry, `Stolen!`],
    player => [Mood.confused, `Stolen?`],
    npc => [Mood.angry, `Yes, yes! Do I have to repeat myself?`],
    options => [
        `Can I be of help?`,
        [
            player => [Mood.neutral, `Can I be of help?`],
            npc => [Mood.happy, `Help? Oh wonderful, dear traveller!`],
            npc => [Mood.happy, `Yes I could do with an extra pair of eyes here.`],
            player => [Mood.neutral, `???`],
            npc => [
                Mood.neutral,
                `There must be some evidence of what has happened here. Perhaps you could assist me in searching for clues?`,
            ],
            player => [Mood.neutral, `I would be happy to.`],
            execute(() => reaches(player, Stage.started)),
            npc => [Mood.neutral, `Try searching the surrounding area.\nIf you find anything unusual, bring it here.`],
        ],
        `I'm not sure I can help.`,
        [
            player => [Mood.neutral, `I'm not sure I can help.`],
            npc => [Mood.sad, `Oh dear, what am I to do? The safety of this whole area is in jeopardy!`],
        ],
        `I'm not interested.`,
        [
            player => [Mood.neutral, `I'm not interested.`],
            npc => [Mood.angry, `That's typical, nowadays.\nIt's left to us wizards to do all the work.`],
        ],
    ],
];

export const beforeQuest = (player: Player): DialogueTree => [
    npc => [Mood.sad, `Oh my, oh my!`],
    options => [
        `What's the matter?`,
        [
            player => [Mood.neutral, `What's the matter?`],
            npc => [Mood.sad, `Oh dear, oh dear.\nDarn and drat!`],
            npc => [Mood.sad, `We try hard to keep this town protected.`],
            npc => [Mood.sad, `But how can we do that when the Watchtower isn't working?`],
            player => [Mood.neutral, `What do you mean it isn't working?`],
            npc => [
                Mood.neutral,
                `The Watchtower here works by the power of magic.\nAn ancient spell designed to ward off ogres\nthat has been in place here for many moons.`,
            ],
            npc => [
                Mood.sad,
                `The exact knowledge of the spell is lost to us now,\nbut the essence of the spell\nhas been infused into four powering crystals\nthat keep the tower protected from the hordes in the Feldips.`,
            ],
            options => [
                `So how come the spell doesn't work?`,
                asks(player),
                `I'm not interested in your rantings.`,
                [player => [Mood.neutral, `I'm not interested in your rantings.`], npc => [Mood.angry, `Hmph! Suit yourself.`]],
            ],
        ],
        `You wizards are always complaining.`,
        [
            player => [Mood.happy, `You wizards are always complaining.`],
            npc => [Mood.angry, `Complaining? Complaining!`],
            npc => [
                Mood.neutral,
                `What folks these days don't realise\nis that if it weren't for us wizards,\nthis entire world would be overrun\nwith every creature you could possibly imagine.\nAnd some you couldn't even conceive of!`,
            ],
        ],
    ],
];

// --- What the bushes gave ---

/** Lost City asks for the robe before each of the four lines, so that the other three never tell: a slip of its script. */
const NO_EVIDENCE = [
    [ROBE, `I have this robe...`],
    [DAGGER, `I found this dagger...`],
    [ARMOUR, `I have this armour...`],
    [EYE_PATCH, `I have an eye patch...`],
] as const;
export const isNoEvidence: DialogueTree = [
    npc => [Mood.confused, `Let me see...`],
    npc => [Mood.neutral, `No, sorry, this is not evidence.\nYou need to keep searching, I'm afraid.`],
];

const whatToDo = (player: Player): DialogueTree => [
    player => [Mood.confused, `So what do I do?`],
    npc => [
        Mood.neutral,
        `You need to be fearless and gain entrance to\nGu'Tanoth, the city of the ogres, then find out how to\nnavigate the caves.`,
    ],
    player => [Mood.neutral, `That sounds scary...`],
    npc => [Mood.neutral, `Ogres are nasty creatures, yes. Only a strong warrior,\nand a clever one at that, can get the better of them.`],
    player => [Mood.neutral, `What do I need to do to get into the city?`],
    npc => [
        Mood.neutral,
        `Well, the guards need to be dealt with.\nYou could start by checking out the ogre settlements found around here.`,
    ],
    execute(() => reaches(player, Stage.showedNails)),
    npc => [Mood.happy, `Tribal ogres often dislike their neighbours...`],
];
const NOT_YET: DialogueTree = [
    npc => [Mood.neutral, `It's no good searching the caves. Well, not yet, anyway.`],
    player => [Mood.confused, `Why not?`],
    npc => [Mood.neutral, `They are deep and complex. The only way you will navigate the caves is to have a map or something.`],
    npc => [Mood.neutral, `It may be that the ogres have one...`],
    player => [Mood.confused, `And how do you know that?`],
    npc => [Mood.happy, `Well... I don't.`],
];
export const showsNails = (player: Player): DialogueTree => {
    const next: DialogueTree = [
        ...NOT_YET,
        options => [
            `So what do I do?`,
            whatToDo(player),
            `I won't bother then.`,
            [
                player => [Mood.neutral, `I won't bother then.`],
                npc => [Mood.angry, `Won't bother? Won't bother!`],
                npc => [Mood.confused, `Perhaps this quest is too hard for you?`],
            ],
        ],
    ];
    return [
        player => [Mood.happy, `Have a look at these...`],
        npc => [Mood.neutral, `Interesting, very interesting.`],
        npc => [Mood.confused, `Long nails... grey in colour.\nWell chewed...`],
        npc => [Mood.happy, `Of course! They belong to a skavid!`],
        player => [Mood.confused, `A skavid?`],
        npc => [Mood.neutral, `A servant race to the ogres:\ngrey, depressed-looking creatures,\nalways losing nails, teeth and hair!`],
        npc => [Mood.neutral, `They inhabit the caves in the Feldip Hills.`],
        npc => [Mood.neutral, `They normally keep to themselves, though.\nIt's unusual for them to venture from their caves.`],
        options => [
            `What do you suggest I do?`,
            [player => [Mood.neutral, `What do you suggest I do?`], ...next],
            `Shall I search the caves?`,
            [player => [Mood.neutral, `Shall I search the caves?`], ...next],
        ],
    ];
};

export const whileSearching = (player: Player): DialogueTree => [
    npc => [Mood.happy, `Hello again.\nDid you find anything of interest?`],
    leadTo(() => {
        if (holds(player, NAILS)) {
            return showsNails(player);
        }
        const found = NO_EVIDENCE.find(([key]) => holds(player, key));
        if (found) {
            return [player => [Mood.happy, found[1]], ...isNoEvidence];
        }
        return [
            player => [Mood.sad, `No, sorry, nothing yet.`],
            npc => [Mood.sad, `Oh dear, oh dear, there must be something,\nsomewhere...`],
        ];
    }),
];
