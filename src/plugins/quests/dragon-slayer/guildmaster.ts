import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, setStage, stageOf } from './stages';

/**
 * The Guildmaster of the Champions' Guild: 2004scape's guild_master.rs2. He greets everyone and says what the guild
 * is; before the quest, a player may ask him about rune plate mail instead, and he sends them to Oziach.
 */

const whatIsThisPlace: DialogueTree = [
    player => [Mood.quiz, `What is this place?`],
    guildmaster => [
        Mood.neutral,
        `This is the Champions' Guild. Only adventurers who have proved themselves worthy by gaining influence from quests are allowed in here.`,
    ],
];

const runePlate = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Do you know where I could get a Rune Plate mail body?`],
    guildmaster => [Mood.neutral, `I have a friend called Oziach, who could help you out with one.`],
    guildmaster => [
        Mood.neutral,
        `Oziach lives in a hut, by the cliffs to the west of Edgeville. He can be a little...odd...sometimes, though.`,
    ],
    execute(() => setStage(player, Stage.spokenToGuildmaster)),
];

export const talkToGuildmaster: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guildmaster' }],
        [
            guildmaster => [Mood.neutral, `Greetings!`],
            ...(stageOf(player) === Stage.notStarted
                ? [
                      options => [
                          `What is this place?`,
                          whatIsThisPlace,
                          `Do you know where I could get a Rune Plate mail body?`,
                          runePlate(player),
                      ],
                  ]
                : whatIsThisPlace),
        ],
    );
};
