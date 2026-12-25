import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, setStage, stageOf } from './stages';

/**
 * The Guildmaster of the Champions' Guild before the quest: asked about rune plate mail, he sends the player to Oziach (Lost
 * City 377's guild_master.rs2). Afterwards he is himself (npcs/varrock/champions-guild-master.plugin.ts).
 */
// UNVERIFIED (CQ-48): his words here, part Classic's and part OSRS's by Lost City; tip.it's guide of November 2005 and
// salmoneus.net's of December 2005 bear out that Oziach is a friend of his, and the question. A film would settle them.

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
    if (stageOf(player) !== Stage.notStarted) {
        return PASS;
    }
    await dialogue(
        [player, { npc, key: 'guildmaster' }],
        [
            guildmaster => [Mood.neutral, `Greetings!`],
            options => [`What is this place?`, whatIsThisPlace, `Do you know where I could get a Rune Plate mail body?`, runePlate(player)],
        ],
    );
};
