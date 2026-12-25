import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/** A talk with one villager, a piece at a time: what is said, or which of some answers is chosen. */
export interface Talk {
    player: Player;
    npc: Npc | string;
}

type Line = [who: 'npc' | 'player', text: string];
export const says = (text: string): Line => ['npc', text];
export const asks = (text: string): Line => ['player', text];

/** Says the lines one after another; false when the player walked off in the middle. */
export const say = async ({ player, npc }: Talk, ...lines: Line[]): Promise<boolean> => {
    const tree: DialogueTree = lines.map(([who, text]) =>
        who === 'npc' ? villager => [Mood.neutral, text] : player => [Mood.neutral, text],
    );
    return dialogue([player, { npc, key: 'villager' }], tree);
};

export const box = ({ player }: Talk, itemKey: string, text: string): Promise<boolean> => dialogue([player], [item => [itemKey, text]]);

/** Asks which, and answers with it: undefined when they walked off. */
export const choose = async <T extends string>({ player }: Talk, ...answers: T[]): Promise<T | undefined> => {
    let chosen: T | undefined;
    await dialogue([player], [options => answers.flatMap(answer => [answer, [execute(() => (chosen = answer))]])]);
    return chosen;
};
