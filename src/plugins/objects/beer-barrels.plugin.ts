import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * A beer glass held to the tap of a barrel is a glass of beer, for nothing: Lost City 377's barrels.rs2, and recorded (OSRS 3211, t2703 to
 * t2705). The barbarians' barrels are another object, and not to be touched.
 */
const BARREL = 'rs:object/364';
const [EMPTY, FULL] = ['rs:beer_glass', 'rs:beer'];
const BENDS_DOWN = 827;

const fills: itemOnObjectActionHandler = ({ player, item }) => {
    const slot = player.inventory.findIndex(item.itemId);
    if (slot === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: gameId(FULL), amount: 1 });
    player.playAnimation(BENDS_DOWN);
    player.playSound('rs:sound/tap_fill');
    player.sendMessage('You fill the glass with beer.');
};

export default {
    pluginId: 'rs:beer_barrels',
    hooks: [{ type: 'item_on_object', objectIds: BARREL, itemIds: EMPTY, walkTo: true, handler: fills }],
} satisfies ContentPlugin;
