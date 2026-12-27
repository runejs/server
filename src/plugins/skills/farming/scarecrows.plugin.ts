import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { SCARECROW_LEVEL, swaps } from './acts';

/**
 * A scarecrow is an empty sack filled with straw from a bale, driven onto a bronze spear, with a watermelon for a head (Jagex's manual, 1875,
 * 2 November 2006). The filling is recorded (OSRS 1846, t11508 to t11510).
 *
 * UNVERIFIED (MR-81): that nothing is said of the spear and the melon, nor learned by any of it. A film of one being made would settle it.
 */
const BALES = [298, 299, 300, 304, 8713, 8714, 8715, 8716].map(id => `rs:object/${id}`);
const [EMPTY, FILLED, ON_SPEAR, WHOLE] = ['rs:empty_sack', 'rs:hay_sack', 'rs:hay_sack:6058', 'rs:scarecrow'];
const FILLS_SACK = 832;
const STEPS = [
    { from: FILLED, with: 'rs:bronze_spear', to: ON_SPEAR },
    { from: ON_SPEAR, with: 'rs:watermelon', to: WHOLE },
];

const isAble = (player: Player): boolean => {
    if (player.skills.getLevel('farming') >= SCARECROW_LEVEL) {
        return true;
    }
    player.sendMessage(`You need a Farming level of ${SCARECROW_LEVEL} to make a scarecrow.`);
    return false;
};

const stuffs: itemOnObjectActionHandler = ({ player }) => {
    if (isAble(player) && swaps(player, EMPTY, FILLED)) {
        player.playAnimation(FILLS_SACK);
        player.playSound('rs:sound/sand_bucket', 1, 10);
        player.sendMessage('You fill the sack with straw.');
    }
};

export default {
    pluginId: 'rs:scarecrows',
    hooks: [
        { type: 'item_on_object', objectIds: BALES, itemIds: EMPTY, walkTo: true, handler: stuffs },
        ...STEPS.map(({ from, with: part, to }) => ({
            type: 'item_on_item' as const,
            items: [{ item1: from, item2: part }],
            handler: ({ player }: ItemOnItemAction): void => {
                if (isAble(player) && player.removeFirstItem(gameId(part)) !== -1) {
                    swaps(player, from, to);
                }
            },
        })),
    ],
} satisfies ContentPlugin;
