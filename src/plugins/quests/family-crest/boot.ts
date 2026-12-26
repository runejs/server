import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, setStage, stageOf } from './stages';

/** Boot, in the Dwarven Mine, who knows where the best gold is: crest_boot.rs2. */
const highQualityGold = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello. I'm in search of very high quality gold.`],
    execute(() => {
        if (stageOf(player) === Stage.spokenToAvan) {
            setStage(player, Stage.spokenToBoot);
        }
    }),
    boot => [
        Mood.quiz,
        `High quality gold eh? Hmmm... Well, the very best quality gold that I know of, is just East of the large city Ardougne, underground somewhere.`,
    ],
    boot => [Mood.neutral, `I don't believe it's exactly easy to get to though...`],
];

const hello = (): DialogueTree => [player => [Mood.neutral, `Hello short person.`]];

const why = (): DialogueTree => [
    player => [Mood.quiz, `Why are you called Boot?`],
    boot => [Mood.neutral, `I'm called Boot, because when I was very young, I used to sleep, in a large boot.`],
    player => [Mood.neutral, `Yeah, great, I didn't want your life story.`],
];

const seeksGold = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage === Stage.spokenToAvan || stage === Stage.spokenToBoot;
};

export const talkToBoot: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'boot' }],
        [
            boot => [Mood.neutral, `Hello tall person.`],
            options => [
                ...(seeksGold(player) ? [`Hello. I'm in search of very high quality gold.`, [leadTo(highQualityGold)]] : []),
                `Hello short person.`,
                [leadTo(hello)],
                `Why are you called boot?`,
                [leadTo(why)],
            ],
        ],
    );
};
