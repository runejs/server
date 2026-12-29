import { findItem } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';

const GRAPPLE = 'rs:mith_grapple:9419';

/** crossbow_grappling, the shot of every grapple. */
export const GRAPPLING_SOUND = 2928;

export interface GrappleLevels {
    agility: number;
    ranged: number;
    strength: number;
}

/**
 * Whether the player may grapple: a crossbow worn, the grapple in the ammo slot, and the shortcut's levels. Each refusal in
 * OSRS's words, the levels in 2009scape's.
 */
// UNVERIFIED (NS-54): that any crossbow will do is OSRS's; 2009scape takes only mithril, adamant, rune and Dorgeshuun. A
// 2006 text or video would settle it.
export const mayGrapple = async (player: Player, needs: GrappleLevels): Promise<boolean> => {
    const weapon = player.getEquippedItem('main_hand') ?? player.getEquippedItem('2h');
    const crossbow = !!weapon && (findItem(weapon.itemId)?.groups ?? []).includes('crossbow');
    if (!crossbow) {
        player.sendMessage('You need a crossbow equipped to do that.');
        return false;
    }
    if (player.getEquippedItem('quiver')?.itemId !== gameId(GRAPPLE)) {
        player.sendMessage('You need a mithril grapple tipped bolt with a rope to do that.');
        return false;
    }
    const { skills } = player;
    if (
        skills.getLevel('agility') < needs.agility ||
        skills.getLevel('ranged') < needs.ranged ||
        skills.getLevel('strength') < needs.strength
    ) {
        await dialogue(
            [player],
            [
                text =>
                    `You need at least ${needs.agility} Agility, ${needs.ranged} Ranged,\nand ${needs.strength} Strength to use this shortcut.`,
            ],
        );
        return false;
    }
    return true;
};

// UNVERIFIED (CW-5): one use in 25 is Mod Ash's, of 2018 ("I think" standard); the RS Wiki of Nov 2006 says only
// "sometimes". That a shortcut of two shots rolls once, and that the walls roll at all, is our choice. A break recorded on
// the raft, the volcano or a wall would settle those.
const BREAKS_ONE_IN = 25;

/** The grapple untied at the end of a shortcut: now and then it is broken. */
export const untieGrapple = (player: Player): void => {
    if (Math.floor(random() * BREAKS_ONE_IN) === 0) {
        player.equipment.remove(equipmentIndex('quiver'));
        player.sendMessage('After untying the rope, you find that your grapple is broken and useless.');
    }
};
