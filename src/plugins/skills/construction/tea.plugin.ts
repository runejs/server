import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';

/**
 * Tea in a house's kitchen, which gives Construction for a while by the cup it is drunk from (data/config/drinks.json): leaves in the pot, the hot
 * kettle over them, a cup poured, and milk to taste (the OSRS wiki's Cup of tea (Player-owned house); the items by Jagex's names). None of it leaves the
 * house (visits.ts).
 *
 * UNVERIFIED (MF-123): Cooking 20, 52 experience a pot, and the four cups are the OSRS wiki's; what is said below level 20, 2009scape's.
 */
const TEA_LEVEL = 20;
const TEA_XP = 52;

interface TeaSet {
    pot: string;
    withLeaves: string;
    /** With tea in it: four cups, three, two and one. */
    tea: string[];
    cup: string;
    cupOfTea: string;
    milky: string;
}
const teaSet = (pot: string, withLeaves: string, tea: number[], cup: string, cupOfTea: number): TeaSet => ({
    pot,
    withLeaves,
    tea: tea.map((id, poured) => (id < 7700 ? `rs:pot_of_tea_${4 - poured}` : `rs:pot_of_tea_${4 - poured}:${id}`)),
    cup,
    cupOfTea: `rs:cup_of_tea:${cupOfTea}`,
    milky: `rs:cup_of_tea:${cupOfTea + 1}`,
});
const SETS = [
    teaSet('rs:teapot', 'rs:teapot_with_leaves', [7692, 7694, 7696, 7698], 'rs:empty_cup:7728', 7730),
    teaSet('rs:teapot:7714', 'rs:teapot_with_leaves:7712', [7704, 7706, 7708, 7710], 'rs:porcelain_cup:7732', 7733),
    teaSet('rs:teapot:7726', 'rs:teapot_with_leaves:7724', [7716, 7718, 7720, 7722], 'rs:porcelain_cup:7735', 7736),
];

/** One item used on the other, in either order: each is left as what it becomes, or gone. */
const mix = (
    one: string,
    other: string,
    oneAfter: string,
    otherAfter: string | null,
    first?: (action: ItemOnItemAction) => boolean,
): PluginHook => ({
    type: 'item_on_item',
    items: [{ item1: one, item2: other }],
    handler: action => {
        if (first && !first(action)) {
            return;
        }
        const { player, usedItem, usedSlot, usedWithSlot } = action;
        const [slot, otherSlot] = usedItem.itemId === gameId(one) ? [usedSlot, usedWithSlot] : [usedWithSlot, usedSlot];
        player.inventory.set(slot, { itemId: gameId(oneAfter), amount: 1 });
        player.inventory.set(otherSlot, otherAfter === null ? null : { itemId: gameId(otherAfter), amount: 1 });
    },
});

const brew = ({ player }: ItemOnItemAction): boolean => {
    if (!player.skills.hasLevel('cooking', TEA_LEVEL)) {
        void dialogue([player], [text => `You need to be level ${TEA_LEVEL} to make tea.`]);
        return false;
    }
    player.skills.addExp('cooking', TEA_XP);
    return true;
};

export default {
    pluginId: 'rs:house_tea',
    hooks: SETS.flatMap(({ pot, withLeaves, tea, cupOfTea, milky }) => [
        mix(pot, 'rs:tea_leaves', withLeaves, null),
        mix(withLeaves, 'rs:hot_kettle', tea[0], 'rs:kettle', brew),
        mix(cupOfTea, 'rs:bucket_of_milk', milky, 'rs:bucket'),
        // Any pot fills any cup
        ...tea.flatMap((full, poured) => SETS.map(set => mix(full, set.cup, tea[poured + 1] ?? pot, set.cupOfTea))),
    ]),
} satisfies ContentPlugin;
