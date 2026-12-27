import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The men and women shut up in West Ardougne, who each have one conversation: the OSRS wiki's Transcript:Man (West Ardougne), Man (level 4)
 * and Woman (West Ardougne); who has which, and the moods, by Lost City 377's man.rs2 and woman.rs2. The choices about Elena, and to stand up
 * to the mourners, are Plague City's and come with it.
 */
const OUTSIDER: DialogueTree = [
    player => [Mood.happy, `Good day.`],
    citizen => [Mood.shock, `An outsider! Can you get me out of this hell hole?`],
    player => [Mood.sad, `Sorry, that's not what I'm here to do.`],
];

const SHUT_IN: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    citizen => [Mood.angry, `Go away. People from the outside shut us in like animals. I have nothing to say to you.`],
];

const KING_TYRAS: DialogueTree = [
    player => [Mood.happy, `Good day.`],
    citizen => [Mood.sad, `We don't have good days here anymore. Curse King Tyras.`],
    options => [
        `Oh okay, bad day then.`,
        [player => [Mood.confused, `Oh okay, bad day then.`]],
        `Why, what has he done?`,
        [
            player => [Mood.quiz, `Why, what has he done?`],
            citizen => [Mood.angry, `His army curses our city with this plague then wanders off again, leaving us to clear up the pieces.`],
        ],
    ],
];

const MOURNERS: DialogueTree = [
    player => [Mood.happy, `Hello, how's it going?`],
    citizen => [
        Mood.shock,
        `Bah, those mourners... they're meant to be helping us, but I think they're doing more harm here than good. They won't even let me send a letter out to my family.`,
    ],
];

const TOUGH_LIFE: DialogueTree = [
    player => [Mood.happy, `Hello, how's it going?`],
    citizen => [Mood.sad, `Life is tough.`],
    options => [
        `Yes, living in a plague city must be hard.`,
        [
            player => [Mood.sad, `Yes, living in a plague city must be hard.`],
            citizen => [
                Mood.angry,
                `Plague? Pah, that's no excuse for the treatment we've received. It's obvious pretty quickly if someone has the plague.`,
            ],
            citizen => [Mood.shifty, `I'm thinking about making a break for it. I'm perfectly healthy, not gonna infect anyone.`],
        ],
        `I'm sorry to hear that.`,
        [player => [Mood.sad, `I'm sorry to hear that.`], citizen => [Mood.sad, `Well, ain't much either you or me can do about it.`]],
    ],
];

export default {
    pluginId: 'rs:west_ardougne_citizens',
    hooks: [
        plainTalk(['rs:man:728', 'rs:woman:352'], OUTSIDER),
        plainTalk(['rs:man:729', 'rs:woman:354', 'rs:woman:362'], SHUT_IN),
        plainTalk(['rs:man:351', 'rs:woman:361'], KING_TYRAS),
        plainTalk(['rs:woman:353', 'rs:woman:363'], MOURNERS),
        plainTalk('rs:woman:360', TOUGH_LIFE),
    ],
} as ContentPlugin;
