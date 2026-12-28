import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { onSpellCast, setCastRule } from './core/spells';

/**
 * Iban's staff: 120 blasts, one spent on a monster and two on a player ("Casting on any NPC uses 1 charge, while casting on another player will use 2
 * charges", tip.it, 28 September 2006; Lost City 377's ibans_blast.rs2). They are the player's and not the staff's, and are had again at the second
 * well of the Underground Pass.
 */
export const IBANS_STAFF = 'rs:ibans_staff';
const FULL = 120;
const KEPT_AS = 'ibansStaffCharges';

const chargesOf = (player: Player): number => Number(player.savedMetadata[KEPT_AS] ?? 0);
export const fillsStaff = (player: Player): void => {
    player.savedMetadata[KEPT_AS] = FULL;
};
const costOf = (target?: Actor): number => (target && isPlayer(target) ? 2 : 1);

const BLAST = 'rs:iban_blast';
setCastRule('ibans-staff', (player, spell, target) =>
    spell.key === BLAST && chargesOf(player) < costOf(target) ? ['You have no charges left on the staff.'] : undefined,
);
onSpellCast('ibans-staff', (player, spell, target) => {
    if (spell.key === BLAST) {
        player.savedMetadata[KEPT_AS] = Math.max(chargesOf(player) - costOf(target), 0);
    }
});

/** "you can see the number of charges remaining in the chat area" (tip.it). UNVERIFIED (CB-127): the words, made like the refusal's. A film of a check would settle it. */
const checksStaff: itemInteractionActionHandler = ({ player }) => {
    const charges = chargesOf(player);
    player.sendMessage(`You have ${charges || 'no'} charge${charges === 1 ? '' : 's'} left on the staff.`);
};

/** On two films of 2007 (qLOlt012bXI, 9:44; ya7Cp845W_M, 8:23) and in Lost City 377. */
const takesInHand: equipmentChangeActionHandler = ({ player, equipmentSlot }) => {
    // What a player logs in with is told without its slot
    if (equipmentSlot) {
        player.sendMessage('You equip the staff of Iban.');
    }
};

export default {
    pluginId: 'rs:ibans_staff',
    hooks: [
        { type: 'equipment_change', eventType: 'equip', itemIds: IBANS_STAFF, multi: true, handler: takesInHand },
        {
            type: 'item_interaction',
            widgets: [widgets.inventory, widgets.equipment],
            itemIds: IBANS_STAFF,
            options: 'check',
            handler: checksStaff,
        },
    ],
} satisfies ContentPlugin;
