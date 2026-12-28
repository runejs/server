import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';

type Outcome = () => unknown;
const outcomes = new WeakMap<Player, Outcome>();

/** What a talk comes to once its box is gone: a fight, a cell, the desert. The last one named, where a talk goes on. */
export const comesTo = (player: Player, outcome: Outcome) => execute(() => outcomes.set(player, outcome));

/** Has the talk, and then what it has come to; nothing of it for whoever walks off in the middle. */
export const talks = async (participants: Parameters<typeof dialogue>[0], tree: DialogueTree): Promise<boolean> => {
    const [player] = participants as [Player];
    outcomes.delete(player);
    const heard = await dialogue(participants, tree);
    const outcome = outcomes.get(player);
    outcomes.delete(player);
    if (heard) {
        await outcome?.();
    }
    return heard;
};
