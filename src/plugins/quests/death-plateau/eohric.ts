import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, goesFrom, stageOf } from './stages';

/** Eohric, head servant of Burthorpe's castle: death_headservant.rs2. */
const QUESTS = `Do you have any quests for me?`;
const ANOTHER_WAY = `Do you know of another way up Death Plateau?`;
const LAST_NIGHT = `I'm looking for the guard that was on last night.`;
const STAYING = `Where is the guard that was on last night staying?`;

const justLooking: DialogueTree = [player => [Mood.neutral, `No, I'm just looking around.`]];
const anotherWay: DialogueTree = [
    player => [Mood.neutral, ANOTHER_WAY],
    eohric => [Mood.neutral, `No, sorry. I wouldn't want to go north-east from here, it's very rocky and barren.`],
];

const ofTheCastle = (): DialogueTree => [
    options => [
        `What is this castle?`,
        [
            player => [Mood.neutral, `What is this castle?`],
            eohric => [
                Mood.neutral,
                `Welcome to Burthorpe Castle! Home to his Royal Highness the Prince of Burthorpe, Heir to the Throne of Asgarnia!`,
            ],
            player => [Mood.shock, `Wow!`],
            leadTo(anythingElse),
        ],
        `Where is the prince?`,
        [
            player => [Mood.neutral, `Where is the prince?`],
            eohric => [Mood.neutral, `We do not disclose his majesty's business.`],
            leadTo(anythingElse),
        ],
        QUESTS,
        [
            player => [Mood.neutral, QUESTS],
            eohric => [Mood.neutral, `Yes actually I do, we need another servant.`],
            player => [Mood.neutral, `Does this noble quest have a name?`],
            eohric => [Mood.shifty, `Yes, it's the... er... Empty the Cesspit Quest!`],
            player => [Mood.angry, `I'll give it a miss!`],
            leadTo(anythingElse),
        ],
        `No, I'm just looking around.`,
        justLooking,
    ],
];
const anythingElse = (): DialogueTree => [eohric => [Mood.neutral, `Anything else I can help you with?`], leadTo(ofTheCastle)];

const answers = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.started:
            return [
                options => [
                    LAST_NIGHT,
                    [
                        player => [Mood.neutral, LAST_NIGHT],
                        eohric => [Mood.neutral, `There was only one guard on last night. Harold. He's a nice lad, if a little dim.`],
                        player => [Mood.neutral, `Do you know where he is staying?`],
                        execute(() => goesFrom(player, Stage.started, Stage.askedEohric)),
                        eohric => [Mood.neutral, `Harold is staying at the Toad and Chicken.`],
                        player => [Mood.neutral, `Thanks!`],
                    ],
                    ANOTHER_WAY,
                    anotherWay,
                    `No, I'm just looking around.`,
                    justLooking,
                ],
            ];
        case Stage.askedEohric:
            return [
                options => [
                    STAYING,
                    [
                        player => [Mood.neutral, STAYING],
                        eohric => [Mood.neutral, `Harold is staying at the local inn, the Toad and Chicken.`],
                    ],
                    ANOTHER_WAY,
                    anotherWay,
                    `No, I'm just looking around.`,
                    justLooking,
                ],
            ];
        case Stage.askedHarold:
            return [
                player => [Mood.neutral, `I found Harold but he won't talk to me!`],
                execute(() => goesFrom(player, Stage.askedHarold, Stage.knowsHisWeakness)),
                eohric => [
                    Mood.neutral,
                    `Hmm. Harold has got in trouble a few times over his drinking and gambling. Perhaps he'd open up after a drink?`,
                ],
                player => [Mood.happy, `Thanks, I'll try that!`],
            ];
        case Stage.knowsHisWeakness:
            return [
                player => [Mood.neutral, `You said that Harold had a weakness?`],
                eohric => [
                    Mood.neutral,
                    `Yes, if you buy Harold a beer he might talk to you. I also know he has a weakness for gambling. Hope that helps!`,
                ],
                player => [Mood.happy, `Thanks for the help!`],
            ];
        default:
            return [leadTo(ofTheCastle)];
    }
};

export const talkToEohric: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'eohric' }],
        [player => [Mood.happy, `Hi!`], eohric => [Mood.happy, `Hi, can I help?`], leadTo(answers)],
    );
};
