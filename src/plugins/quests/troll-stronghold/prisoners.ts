import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { talkToEadgarAtHome } from '@plugins/quests/eadgars-ruse/eadgar';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, hasMark, stageOf } from './stages';

/** Godric and Eadgar through the bars, from four tiles off (OSRS 740 t1789 and t1851, 741 t68); troll_godric.rs2, troll_eadgar.rs2. At home he is Eadgar's Ruse's. */
export const THROUGH_THE_BARS = 4;

export const talkToGodric: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'godric', minds: 'any' }],
        stageOf(player) >= Stage.freedGodric
            ? [godric => [Mood.happy, `Don't worry about me, I'll be out again soon enough.`]]
            : [
                  player => [Mood.happy, `How are you doing in there?`],
                  godric => [Mood.happy, `I'm a little weakened by my stay, but nothing serious. How soon can you get me out of here?`],
                  player => [Mood.neutral, `I haven't found the key yet.`],
                  godric => [Mood.confused, `One of the guards is bound to have it. Find a way to get it off them!`],
              ],
    );
};

const inHisCell = (player: Player): DialogueTree =>
    hasMark(player, 'freedEadgar')
        ? [eadgar => [Mood.happy, `Don't worry about me, I'll be out in a jiffy. Talk to me at my home.`]]
        : [
              player => [Mood.happy, `How are you doing in there?`],
              eadgar => [Mood.scared, `I'm fine! Just dandy! A bit cold, I keep asking them to install a fireplace but they don't listen.`],
              player => [Mood.neutral, `I haven't found the key.`],
              eadgar => [Mood.scared, `It's on the guard's belt, silly. Free me and I can cook you something good!`],
          ];

/** His cell lies in the map square to the west of his cave. */
const CAVE_FROM_X = 2880;
export const talkToEadgar: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (npc.position.x >= CAVE_FROM_X) {
        await talkToEadgarAtHome(action);
        return;
    }
    await dialogue([player, { npc, key: 'eadgar', minds: 'any' }], inHisCell(player));
};
