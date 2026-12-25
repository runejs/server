import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/**
 * What may not be brought to holy Entrana. The rule is the OSRS wiki's (Entrana, "Prohibited items"): nothing worn
 * or wielded that has an attack, defence or strength bonus, and no banner, but for the clothing it names; jewellery
 * and ammunition pass, darts do not (they are wielded). Lost City 377 lists item categories instead, but they are
 * incomplete (no halberd, whip or Barrows piece has a restricted one), and it lets every boot pass, where the wiki
 * names the few that do.
 */
const PASSING_SLOTS: ReadonlySet<string> = new Set(['neck', 'ring', 'quiver']);

// UNVERIFIED (CW-6): which clothing passes in spite of its bonuses is the OSRS wiki's list of today, as far as the 435
// cache has the items. A list of 2006 of what the monks refuse would settle it.
/** Let through though they have bonuses. */
const ALLOWED = [
    // Wizard robes, trimmed and gold-trimmed too
    'rs:blue_wizard_hat',
    'rs:black_wizard_hat',
    'rs:wizard_robe',
    'rs:wizard_hat_g',
    'rs:wizard_hat_t',
    'rs:wizard_robe_g',
    'rs:wizard_robe_t',
    // Zamorak monk robes
    'rs:zamorak_robe',
    // H.A.M. robes
    'rs:ham_hood',
    'rs:ham_shirt',
    'rs:ham_robe',
    'rs:ham_cloak',
    // Gnome and Canifis clothing, and the H.A.M. boots, which share their names
    'rs:hat',
    'rs:robe_top',
    'rs:robe_bottoms',
    'rs:boots',
    // Fremennik clothing; its helms are armour
    'rs:fremennik_hat',
    'rs:fremennik_shirt',
    'rs:fremennik_robe',
    'rs:fremennik_skirt',
    'rs:fremennik_cloak',
    'rs:fremennik_boots',
    // Gloves and boots
    'rs:leather_gloves',
    'rs:ice_gloves',
    'rs:leather_boots',
    'rs:boots_of_lightness',
    'rs:climbing_boots',
    'rs:spiked_boots',
    'rs:rock_shell_boots',
    // Coloured, god and team capes
    'rs:cape',
    'rs:saradomin_cape',
    'rs:guthix_cape',
    'rs:zamorak_cape',
    ...Array.from({ length: 50 }, (_, team) => `rs:team_${team + 1}_cape`),
    // Ghostly robes: the monks object to them only since 6 Aug 2015
    'rs:ghostly_hood',
    'rs:ghostly_robe',
    'rs:ghostly_cloak',
    'rs:ghostly_gloves',
    'rs:ghostly_boots',
    // God books and the magic secateurs
    'rs:holy_book',
    'rs:unholy_book',
    'rs:book_of_balance',
    'rs:magic_secateurs',
];
const ALLOWED_KEYS: ReadonlySet<string> = new Set(ALLOWED);

/**
 * The gloves of the clothing above (Canifis, Fremennik, H.A.M.), by their exact keys: the Culinaromancer's armoured
 * gloves share the name.
 */
const ALLOWED_GLOVES: ReadonlySet<string> = new Set([
    'rs:gloves',
    'rs:gloves:2912',
    'rs:gloves:2922',
    'rs:gloves:2932',
    'rs:gloves:2942',
    'rs:gloves:3799',
    'rs:gloves:4308',
]);

/** Refused though they are not worn: the dwarf multicannon's parts. */
const CANNON_PARTS: ReadonlySet<number> = new Set(
    ['rs:cannon_base', 'rs:cannon_stand', 'rs:cannon_barrels', 'rs:cannon_furnace'].map(key => gameId(key)),
);

/** An allowed item, or another of its name (`rs:cape:1019` is an `rs:cape`). */
const isAllowed = (key: string): boolean => ALLOWED_GLOVES.has(key) || ALLOWED_KEYS.has(key.replace(/:\d+$/, ''));

/** Whether the monks refuse this item on Entrana. */
export const forbiddenOnEntrana = (itemId: number): boolean => {
    if (CANNON_PARTS.has(itemId)) {
        return true;
    }
    const item = findItem(itemId);
    const equipment = item?.equipmentData;
    if (!item || !equipment?.equipmentSlot || PASSING_SLOTS.has(equipment.equipmentSlot) || isAllowed(item.key)) {
        return false;
    }
    if (equipment.weaponInfo?.style === 'banner') {
        return true;
    }
    // A weapon's speed is not a bonus, and prayer is no weapon: robes with it pass. Darts, javelins and blackjacks
    // have a strength bonus alone.
    const { speed, ...attack } = equipment.offensiveBonuses ?? {};
    const { prayer, ...strength } = equipment.skillBonuses ?? {};
    return [attack, equipment.defensiveBonuses ?? {}, strength].some(bonuses => Object.values(bonuses).some(bonus => !!bonus));
};

/** The monks' search: whether the player carries or wears anything forbidden on Entrana. */
export const carriesWeaponryOrArmour = (player: Player): boolean =>
    [...player.inventory.items, ...player.equipment.items].some(item => !!item && forbiddenOnEntrana(item.itemId));
