import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * Weapon poison on a weapon, as 2004scape's make_weapon_poisoned: the weapon's poisoned variation (its `:p`) takes
 * its place, five at a time for what comes in stacks (arrows, bolts, darts, knives, javelins) and one at a time for
 * a dagger or a spear, and the poison leaves an empty vial. A weapon with no poisoned form is not touched.
 */
const WEAPON_POISON = 'rs:weapon_poison';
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
    const [weapon, weaponSlot, poisonSlot] =
        usedItem.itemId === findItem(WEAPON_POISON)?.gameId ? [usedWithItem, usedWithSlot, usedSlot] : [usedItem, usedSlot, usedWithSlot];
    const base = findItem(weapon.itemId);
    const poisoned = base?.key ? findItem(`${base.key}:p`) : null;
    if (!base?.key || !poisoned) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const held = player.inventory.items[weaponSlot];
    if (!held || held.itemId !== weapon.itemId) {
        return;
    }
    if (base.stackable) {
        const dosed = Math.min(held.amount, STACK_DOSE);
        const whole = held.amount === dosed;
        const intoStack = player.inventory.has(poisoned.gameId);
        if (!whole && !player.inventory.canFit({ itemId: poisoned.gameId, amount: dosed })) {
            player.sendMessage("You don't have enough inventory space.");
            return;
        }
        player.inventory.set(poisonSlot, { itemId: VIAL, amount: 1 });
        if (whole && !intoStack) {
            // The whole stack poisoned: it stays in its slot
            player.inventory.set(weaponSlot, { itemId: poisoned.gameId, amount: dosed });
        } else {
            player.inventory.set(weaponSlot, whole ? null : { itemId: held.itemId, amount: held.amount - dosed });
            player.inventory.add({ itemId: poisoned.gameId, amount: dosed });
        }
    } else {
        player.inventory.set(weaponSlot, { itemId: poisoned.gameId, amount: 1 });
        player.inventory.set(poisonSlot, { itemId: VIAL, amount: 1 });
    }
    const line = POISONED_LINES.find(([pattern]) => pattern.test(base.key ?? ''))?.[1];
    if (line) {
        player.sendMessage(line);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:weapon_poison',
    hooks: [{ type: 'item_on_item', items: [{ item1: WEAPON_POISON }], handler: poisonWeapon }],
};

export default plugin;
