import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/** The amulet, and the one the Old crone enchants in Ghosts Ahoy. */
const AMULETS = ['rs:ghostspeak_amulet', 'rs:ghostspeak_amulet:4250'];

/** Whether the player makes sense of ghosts: with a ghostspeak amulet on. */
export const understandsGhosts = (player: Player): boolean => AMULETS.some(amulet => player.isItemEquipped(amulet));

/** What Port Phasmatys' ghosts say to anyone else, two boxes, as recorded of a disciple and of Necrovarus (OSRS 376 t5521 and t5923). */
export const wail = async (player: Player, npc: Npc | string): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'ghost' }],
        [ghost => [Mood.neutral, `Woooo wooo wooooo woooo`], text => `You cannot understand the ghost.`],
    );
};

/** A ghost's talk or trade, for those who understand it; it wails at the rest. */
export const understood =
    (then: (action: NpcInteractionAction) => void | Promise<void>) =>
    async (action: NpcInteractionAction): Promise<void> => {
        if (!understandsGhosts(action.player)) {
            await wail(action.player, action.npc);
            return;
        }
        await then(action);
    };
