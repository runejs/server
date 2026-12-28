import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/** Him, as anybody sees him who has not begun Swan Song: the map has him as another NPC, which shows this one. */
export const WISE_OLD_MAN = 'rs:wise_old_man';

const MET = 'metWiseOldMan';

/** Whether he and the player have been introduced: he is short with whoever has not said hello (Jagex keeps it in his jobs' own variable, wom_task, as 1). */
export const hasMetHim = (player: Player): boolean => player.savedMetadata[MET] === true;
export const meetsHim = (player: Player): void => {
    player.savedMetadata[MET] = true;
};

/** What he says to a stranger at his shelves and his telescope: both games' transcripts, RuneScape's of the telescope too. */
export const sendsStrangerOff = (player: Player, npc: Npc | string = WISE_OLD_MAN): Promise<boolean> =>
    dialogue(
        [player, { npc, key: 'man' }],
        [man => [Mood.angry, "It'd be politer to come and talk to me before you start messing around with my possessions!"]],
    );
