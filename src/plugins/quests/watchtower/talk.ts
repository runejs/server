import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';

/** Put into a tree where a talk leads to a deed: it is done once the boxes are heard out and shut. */
export type AtItsEnd = (deed: () => unknown) => DialogueTree[number];

export const talksWith = async (player: Player, npc: Npc, tree: (atItsEnd: AtItsEnd) => DialogueTree): Promise<void> => {
    let deed: (() => unknown) | undefined;
    const isHeardOut = await dialogue(
        [player, { npc, key: 'npc' }],
        tree(next =>
            execute(() => {
                deed = next;
            }),
        ),
    );
    if (isHeardOut) {
        await deed?.();
    }
};

/** What Lost City's ~npc_retaliate does. */
export const goesFor = (npc: Npc, player: Player): void => {
    if (npc.exists) {
        turnOn(npc, player);
    }
};
