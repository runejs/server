import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What TzHaar-Mej-Kah, the master of the Fight Pit, says into the chatboxes of those in it: on film (video SofE4ylLApU, 24 March 2007,
 * at 3:02 and 3:33; the second also toS7kJ6gNps, 8 March 2007, at 0:17), with a face of its own for each.
 *
 * UNVERIFIED (TZ-7): which faces those are; these come nearest. The heads set side by side with ours would settle it.
 */
const LINES = {
    wait: [Mood.neutral, 'Wait for my signal before fighting.'],
    fight: [Mood.happy, 'FIGHT!'],
} as const;

export const MEJ_KAH = 'rs:tzhaar_mej_kah';

export const kahSays = async (player: Player, line: keyof typeof LINES): Promise<void> => {
    const tree: DialogueTree = [(kah: Npc) => [...LINES[line]]];
    await dialogue([player, { npc: MEJ_KAH, key: 'kah' }], tree);
};
