import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';

/**
 * Weapon poison on a weapon, as 2004scape's make_weapon_poisoned: the weapon's poisoned form takes its place, five at a time for what comes in stacks (arrows, bolts,
 * darts, knives, javelins) and one at a time for a dagger or a spear, and the poison leaves an empty vial. The two stronger kinds are put on just so ("one vial will
 * poison one melee weapon or up to 5 projectiles", the RuneScape wiki of each, 23 June 2007), on whatever has a (p+) and a (p++) in the 435's cache. A weapon with no
 * poisoned form is not touched, nor one that is poisoned already.
 *
 * UNVERIFIED (MF-182): that the stronger kinds are said to be put on in the plain one's words. A film or a recording of one would settle it.
 */
export const POISONS = ['rs:weapon_poison', 'rs:weapon_poison_plus', 'rs:weapon_poison_plus_plus'];
/** Each weapon that can be poisoned, with its (p), (p+) and (p++). */
export const WEAPONS = new Map(
    Object.entries(poisonedWeapons.forms).map(([clean, forms]) => [gameId(clean), { clean, forms: forms.slice(0, POISONS.length) }]),
);
const VIAL = 229;
const STACK_DOSE = 5;

/**
 * The line each kind of weapon gets, as the game words it.
 */
const POISONED_LINES: Array<[RegExp, string]> = [
    [/_arrow$/, 'You poison some arrows.'],
    [/_bolt$/, 'You poison some bolts.'],
    [/_dagger$/, 'You poison the dagger.'],
    [/_spear$/, 'You poison a spear.'],
    [/_dart$/, 'You poison some darts.'],
    [/_javelin$/, 'You poison the javelins.'],
    [/_knife$/, 'You poison some knives.'],
];

const poisonWeapon: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const strengthOf = (itemId: number): number => POISONS.findIndex(poison => gameId(poison) === itemId);
    const poisonIsUsed = strengthOf(usedItem.itemId) >= 0;
    const [weapon, weaponSlot, poisonSlot] = poisonIsUsed ? [usedWithItem, usedWithSlot, usedSlot] : [usedItem, usedSlot, usedWithSlot];
    const strength = strengthOf(poisonIsUsed ? usedItem.itemId : usedWithItem.itemId);
    const known = WEAPONS.get(weapon.itemId);
    if (!known) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const poisoned = gameId(known.forms[strength]);
    const held = player.inventory.items[weaponSlot];
    if (!held || held.itemId !== weapon.itemId) {
        return;
    }
    if (findItem(weapon.itemId)?.stackable) {
        const dosed = Math.min(held.amount, STACK_DOSE);
        const whole = held.amount === dosed;
        const intoStack = player.inventory.has(poisoned);
        if (!whole && !player.inventory.canFit({ itemId: poisoned, amount: dosed })) {
            player.sendMessage("You don't have enough inventory space.");
            return;
        }
        player.inventory.set(poisonSlot, { itemId: VIAL, amount: 1 });
        if (whole && !intoStack) {
            // The whole stack poisoned: it stays in its slot
            player.inventory.set(weaponSlot, { itemId: poisoned, amount: dosed });
        } else {
            player.inventory.set(weaponSlot, whole ? null : { itemId: held.itemId, amount: held.amount - dosed });
            player.inventory.add({ itemId: poisoned, amount: dosed });
        }
    } else {
        player.inventory.set(weaponSlot, { itemId: poisoned, amount: 1 });
        player.inventory.set(poisonSlot, { itemId: VIAL, amount: 1 });
    }
    const line = POISONED_LINES.find(([pattern]) => pattern.test(known.clean))?.[1];
    if (line) {
        player.sendMessage(line);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:weapon_poison',
    hooks: [{ type: 'item_on_item', items: POISONS.map(item1 => ({ item1 })), handler: poisonWeapon }],
};

export default plugin;
