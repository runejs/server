import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * Burthorpe's people of Death Plateau, to somebody who has not begun it: Lost City 377's scripts of quest_death, which OSRS's transcripts match.
 * Whether to look for a way up is the quest's to ask. Harold is not here, for whom 377 has no word before the quest, nor Tenzing, behind his shut door.
 */
const PLACE = `What is this place?`;
const QUESTS = `Do you have any quests for me?`;
const NOTHING = `You can't, thanks.`;

const denulth: DialogueTree = [
    options => [
        QUESTS,
        [
            player => [Mood.neutral, QUESTS],
            npc => [Mood.sad, `I don't know if you can help us!`],
            npc => [
                Mood.sad,
                `The trolls have taken up camp on Death Plateau! They are using it to launch raids at night on the village. We have tried to attack the camp but the main path is heavily guarded!`,
            ],
            player => [Mood.neutral, `Perhaps there is a way you can sneak up at night?`],
            npc => [Mood.sad, `If there is another way I do not know of it.`],
            npc => [Mood.confused, `Do you know of such a path?`],
        ],
        PLACE,
        [
            player => [Mood.neutral, PLACE],
            npc => [Mood.happy, `Welcome to the Principality of Burthorpe!`],
            npc => [Mood.neutral, `We are the Imperial Guard for his Royal Highness Prince Anlaf of Burthorpe.`],
            npc => [Mood.neutral, `Can I assist you with anything else?`],
            leadTo(() => denulth),
        ],
        NOTHING,
        [player => [Mood.neutral, NOTHING]],
    ],
];

const eohric: DialogueTree = [
    options => [
        `What is this castle?`,
        [
            player => [Mood.neutral, `What is this castle?`],
            npc => [
                Mood.neutral,
                `Welcome to Burthorpe Castle! Home to his Royal Highness the Prince of Burthorpe, Heir to the Throne of Asgarnia!`,
            ],
            player => [Mood.shock, `Wow!`],
            leadTo(() => anythingElse),
        ],
        `Where is the prince?`,
        [
            player => [Mood.neutral, `Where is the prince?`],
            npc => [Mood.neutral, `We do not disclose his majesty's business.`],
            leadTo(() => anythingElse),
        ],
        QUESTS,
        [
            player => [Mood.neutral, QUESTS],
            npc => [Mood.neutral, `Yes actually I do, we need another servant.`],
            player => [Mood.neutral, `Does this noble quest have a name?`],
            npc => [Mood.shifty, `Yes, it's the... er... Empty the Cesspit Quest!`],
            player => [Mood.angry, `I'll give it a miss!`],
            leadTo(() => anythingElse),
        ],
        `No, I'm just looking around.`,
        [player => [Mood.neutral, `No, I'm just looking around.`]],
    ],
];
const anythingElse: DialogueTree = [npc => [Mood.neutral, `Anything else I can help you with?`], leadTo(() => eohric)];

const dunstan: DialogueTree = [
    options => [
        `Is it OK if I use your anvil?`,
        [
            player => [Mood.neutral, `Is it OK if I use your anvil?`],
            npc => [Mood.neutral, `So you're a smithy are you?`],
            player => [Mood.neutral, `I dabble.`],
            npc => [Mood.neutral, `A fellow smith is welcome to use my anvil!`],
            player => [Mood.happy, `Thanks!`],
            npc => [Mood.neutral, `Anything else before I get on with my work?`],
            leadTo(() => dunstan),
        ],
        `Nothing, thanks.`,
        [player => [Mood.neutral, `Nothing, thanks.`]],
    ],
];

export default {
    pluginId: 'rs:before_death_plateau',
    hooks: [
        plainTalk('rs:denulth', [
            player => [Mood.happy, `Hello!`],
            npc => [Mood.happy, `Hello citizen, how can I help?`],
            leadTo(() => denulth),
        ]),
        plainTalk('rs:eohric', [player => [Mood.happy, `Hi!`], npc => [Mood.happy, `Hi, can I help?`], leadTo(() => eohric)]),
        plainTalk('rs:dunstan', [player => [Mood.happy, `Hi!`], npc => [Mood.happy, `Hi! Did you want something?`], leadTo(() => dunstan)]),
        plainTalk('rs:saba', [player => [Mood.happy, `Hello!`], npc => [Mood.angry, `Why won't people leave me alone?!`]]),
        tells(['rs:archer:1073', 'rs:archer:1074'], `The archer won't talk whilst on duty.`),
        plainTalk('rs:archer:1075', [
            player => [Mood.happy, `Hi!`],
            npc => [Mood.happy, `Thank goodness you opened that door! I've been trapped here since last night!`],
            player => [Mood.happy, `No problem!`],
        ]),
    ],
} satisfies ContentPlugin;
