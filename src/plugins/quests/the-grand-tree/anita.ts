import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { FLAT, GLOUGHS_KEY, Stage, owns, stageOf } from './stages';

/** Anita, west of the swamp, with whom Glough left his key: anita.rs2. UNVERIFIED (CQ-119). */
const handsOverKey = (player: Player): DialogueTree =>
    [
        player => [Mood.neutral, `Hello there.`],
        anita => [Mood.neutral, `Oh hello, I've seen you with the King.`],
        player => [Mood.neutral, `Yes, I'm helping him with a problem.`],
        anita => [Mood.quiz, `You must know my boyfriend Glough then?`],
        player => [Mood.neutral, `Indeed!`],
        anita => [Mood.quiz, `Could you do me a favour?`],
        player => [Mood.confused, `I suppose so.`],
        anita => [Mood.neutral, `Please give this key to Glough, he left it here last night.`],
        ...(player.inventory.hasSpace()
            ? [
                  item => [GLOUGHS_KEY, `Anita gives you a key.`, FLAT],
                  execute(() => giveOrDrop(player, { itemId: gameId(GLOUGHS_KEY), amount: 1 })),
                  anita => [Mood.neutral, `Thanks a lot.`],
                  player => [Mood.shifty, `No...thank you!`],
              ]
            : [anita => [Mood.sad, `You can't carry anymore. Come back when you have some space.`]]),
    ] as DialogueTree;

export const talkToAnita = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    const hasIt = (stage === Stage.heardOfKey || stage === Stage.foundPlans) && !owns(player, GLOUGHS_KEY);
    await dialogue([player, { npc, key: 'anita' }], hasIt ? handsOverKey(player) : [text => `Anita is busy cleaning.`]);
};
