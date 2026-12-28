import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';
import { OGRE_POTION } from './things';

/** The ogre potion, whose order is guam, jangerberries and ground bat bones, and what comes of any other: ogre_potion.rs2. */
const WATER = 'rs:vial_of_water';
const GUAM = 'rs:guam_leaf';
const GUAM_VIAL = 'rs:unfinished_potion';
const BERRIES = 'rs:jangerberries';
const BONES = 'rs:ground_bat_bones';
const WHOLE_BONES = 'rs:bones_bat';
const BERRY_VIAL = 'rs:vial:2389';
const GUAM_AND_BERRIES = 'rs:vial:2390';
const LEVEL = 14;
const XP = 10;

/** The two for others, in the slots they lay in. */
const becomes = (player: Player, { usedSlot, usedWithSlot }: ItemOnItemAction, first: string, second?: string): void => {
    player.inventory.set(usedWithSlot, { itemId: gameId(first), amount: 1 });
    if (second) {
        player.inventory.set(usedSlot, { itemId: gameId(second), amount: 1 });
    } else {
        player.inventory.remove(usedSlot);
    }
};
const mixes =
    (gives: string, ...lines: string[]) =>
    (action: ItemOnItemAction): void => {
        const { player } = action;
        becomes(player, action, gives);
        player.skills.addExp('herblore', XP);
        lines.forEach(line => player.sendMessage(line));
    };
/** human_explodingvial and the vial's own burst, about the chest. */
const BURSTS = { movement: 365, burst: { id: 176, height: 92 } };
/** The second line is Old School's transcript's, for bones on guam: in Lost City its condition holds for nothing one can mix. */
const explodes =
    (line: string) =>
    (action: ItemOnItemAction): void => {
        const { player } = action;
        player.sendMessage(line);
        player.sendMessage('You mixed the ingredients incorrectly and the mixture exploded.');
        becomes(player, action, 'rs:vial');
        player.playAnimation(BURSTS.movement);
        player.playGraphics(BURSTS.burst);
        player.playSound('rs:sound/explosion');
        dealDamage(player, { damage: 5, atOnce: true });
    };
const evaporates = async (action: ItemOnItemAction): Promise<void> => {
    becomes(action.player, action, 'rs:vial');
    await dialogue([action.player], [player => [Mood.sad, `Oh dear, the mixture has evaporated.`]]);
};

const BONES_IN = 'You mix the ground bones into the liquid.';
const NOT_BONES = `Hmmm. Perhaps I shouldn't try and mix these items together. It might have unpredictable results...`;
const NOT_BERRIES = `Hmm, perhaps I shouldn't mix these together. It might have unpredictable results...`;
/** `unless`: what they think of it who have not been told of the potion. */
const RECIPES: { of: [string, string]; does: (action: ItemOnItemAction) => unknown; unless?: string }[] = [
    { of: [BERRIES, WATER], does: mixes(BERRY_VIAL, 'You mix the jangerberries into the water.'), unless: NOT_BERRIES },
    { of: [BERRIES, GUAM_VIAL], does: mixes(GUAM_AND_BERRIES, 'You mix the jangerberries into your potion.'), unless: NOT_BERRIES },
    { of: [BONES, GUAM_AND_BERRIES], does: mixes(OGRE_POTION, BONES_IN, 'You produce a strong potion.') },
    { of: [BONES, WATER], does: evaporates, unless: NOT_BONES },
    { of: [BONES, GUAM_VIAL], does: explodes(BONES_IN), unless: NOT_BONES },
    // Lost City names the wrong vial for the next, and nothing happens
    { of: [BONES, BERRY_VIAL], does: explodes(BONES_IN), unless: NOT_BONES },
    { of: [GUAM, BERRY_VIAL], does: explodes('You mix the guam leaf into the liquid.') },
];
const pair = ([item1, item2]: [string, string]) => ({ item1, item2 });
export const POTION_HOOKS = [
    ...RECIPES.map(({ of, does, unless }) => ({
        type: 'item_on_item' as const,
        items: [pair(of)],
        handler: async (action: ItemOnItemAction): Promise<void> => {
            const { player } = action;
            if (unless && stageOf(player) < Stage.knowsPotion) {
                await dialogue([player], [player => [Mood.confused, unless]]);
                return;
            }
            if (player.skills.getLevel('herblore') < LEVEL) {
                player.sendMessage(`You need a Herblore level of ${LEVEL} or above to make this potion.`);
                return;
            }
            await does(action);
        },
    })),
    {
        type: 'item_on_item' as const,
        items: [pair([WHOLE_BONES, GUAM_AND_BERRIES])],
        handler: ({ player }: ItemOnItemAction): void => {
            player.sendMessage('The bat bones are too bulky to fit into the vial.');
        },
    },
];
