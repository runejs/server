import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import * as data from '../../../../data/config/cooking-recipes.json';

/**
 * What is made in the hand for cooking: two items used on one another become a third (data/config/cooking-recipes.json,
 * after 2004scape's cooking_inv scripts and OSRS recordings), and a burnt dish is emptied. Baking is cooking.plugin's.
 */
interface Recipe {
    use: string[];
    makes: string;
    /** What is left over beside it, as an emptied bowl. */
    alsoGives?: string[];
    level?: number;
    /** What a cook below the level is told they cannot make: 'a Redberry Pie'. */
    a?: string;
    experience?: number;
    says: string;
}

const { dough, emptied } = data;
const recipes: Recipe[] = data.recipes;
const water = dough.water as Record<string, string>;
const emptiedInto = emptied as Record<string, { gives: string; says: string }>;

const keyOf = (itemId: number): string => findItem(itemId)?.key ?? '';

/** A line in a box to be read before going on. */
const box = async (player: Player, line: string): Promise<void> => {
    await dialogue([player], [text => line]);
};

/** Takes one of each, or nothing unless all are there: they may have gone while a question was open. */
const take = (player: Player, keys: string[]): boolean => {
    if (!keys.every(key => player.inventory.has(key))) {
        return false;
    }
    keys.forEach(key => player.removeFirstItem(key));
    return true;
};

const make =
    (recipe: Recipe): itemOnItemActionHandler =>
    async ({ player }) => {
        if (recipe.level !== undefined && player.skills.getLevel(Skill.COOKING) < recipe.level) {
            await box(player, `You need a Cooking level of ${recipe.level} to make ${recipe.a}.`);
            return;
        }
        if (!take(player, recipe.use)) {
            return;
        }
        [recipe.makes, ...(recipe.alsoGives ?? [])].forEach(key => player.giveItem(key));
        if (recipe.experience) {
            player.skills.addExp(Skill.COOKING, recipe.experience);
        }
        player.sendMessage(recipe.says);
    };

/** Flour and water: which dough is asked, and the pot and what held the water are kept. */
const mixDough: itemOnItemActionHandler = async ({ player, usedItem, usedWithItem }) => {
    // Two items go and three come
    if (player.inventory.getOpenSlotCount() < 1) {
        player.sendMessage(dough.noRoom);
        return;
    }
    const held = [usedItem, usedWithItem].map(item => keyOf(item.itemId)).find(key => key in water)!;
    let chosen: (typeof dough.choices)[number] | undefined;
    const choices = dough.choices.flatMap((each): (string | DialogueTree)[] => [each.choice, [execute(() => (chosen = each))]]);
    try {
        await dialogue([player], [options => titled(dough.question, choices)]);
    } catch {
        // The question was closed, or the player did something else
        return;
    }
    if (!chosen || !take(player, [dough.flour, held])) {
        return;
    }
    [dough.emptied, water[held], chosen.makes].forEach(key => player.giveItem(key));
    player.sendMessage(chosen.says);
};

const empty: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const { gives, says } = emptiedInto[keyOf(itemId)];
    player.inventory.remove(itemSlot);
    player.giveItem(gives);
    player.sendMessage(says);
};

/** Two items used on one another, for a hook: it matches either way round. */
const pairs = (used: string[][]) => used.map(([item1, item2]) => ({ item1, item2 }));

const plugin: ContentPlugin = {
    pluginId: 'rs:cooking_recipes',
    hooks: [
        {
            type: 'item_on_item',
            items: Object.keys(water).map(holder => ({ item1: dough.flour, item2: holder })),
            handler: mixDough,
        },
        ...recipes.map(recipe => ({
            type: 'item_on_item' as const,
            items: pairs([recipe.use]),
            handler: make(recipe),
        })),
        { type: 'item_interaction', itemIds: Object.keys(emptiedInto), options: ['empty-dish', 'empty-bowl'], handler: empty },
    ],
};

export default plugin;
