import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { Skill } from '@engine/world/actor/skills';
import { statRandom } from '@engine/world/skill-util/stat-random';
import * as data from '../../../../data/config/cooking-recipes.json';
import { box, makeByHand, type Recipe, take } from './by-hand';

/**
 * What is made in the hand for cooking: two items used on one another become a third (data/config/cooking-recipes.json,
 * after 2004scape's cooking_inv scripts and OSRS recordings), and a burnt dish is emptied. Baking is cooking.plugin's, and
 * wine, which ferments, wine.plugin's.
 */
const { dough, emptied, cake, kebab } = data;
const recipes: Recipe[] = data.recipes;
const water = dough.water as Record<string, string>;
const { ___unverified: _unverified, ...emptiedInto } = emptied as unknown as Record<string, { gives: string; says: string }>;
/** By what the player is told: the pairs that make nothing, or not yet. */
const { ___source: _source, ...notYet } = data.notYet as unknown as Record<string, string[][]>;
const mix: { item: string; called: string; emptied?: string }[] = cake.mix;

const keyOf = (itemId: number): string => findItem(itemId)?.key ?? '';

const make =
    (recipe: Recipe): itemOnItemActionHandler =>
    async ({ player }) =>
        void (await makeByHand(player, recipe));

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

/** Egg, flour and milk in a tin: used one on the tin, the other two are looked for, and asked for by name. */
const mixCake: itemOnItemActionHandler = async ({ player, usedItem, usedWithItem }) => {
    const used = [keyOf(usedItem.itemId), keyOf(usedWithItem.itemId)];
    const missing = mix.filter(({ item }) => !used.includes(item) && !player.inventory.has(item));
    if (missing.length !== 0) {
        await box(player, `You also need ${missing.map(({ called }) => called).join(' and ')} to make a cake.`);
        return;
    }
    if (!take(player, [cake.tin, ...mix.map(({ item }) => item)])) {
        return;
    }
    // In 2004scape's order: the pot, the cake, the bucket
    const [pot, bucket] = mix.flatMap(({ emptied: into }) => into ?? []);
    [pot, cake.makes, bucket].forEach(key => player.giveItem(key));
    player.sendMessage(cake.says);
};

/** A kebab's mix put into pitta bread: a poor cook's comes out smelling, for no experience. */
const fillPitta: itemOnItemActionHandler = ({ player }) => {
    if (!take(player, kebab.use)) {
        return;
    }
    const [low, high] = kebab.odds;
    const good = statRandom(player.skills.getLevel(Skill.COOKING), low, high);
    [kebab.emptied, good ? kebab.good : kebab.bad].forEach(key => player.giveItem(key));
    player.sendMessage(kebab.says);
    player.sendMessage(good ? kebab.saysGood : kebab.saysBad);
    if (good) {
        player.skills.addExp(Skill.COOKING, kebab.experience);
    }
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
        ...Object.entries(notYet).map(([line, used]) => ({
            type: 'item_on_item' as const,
            items: pairs(used),
            handler: (({ player }) => void player.sendMessage(line)) as itemOnItemActionHandler,
        })),
        { type: 'item_on_item', items: pairs(mix.map(({ item }) => [item, cake.tin])), handler: mixCake },
        { type: 'item_on_item', items: pairs([kebab.use]), handler: fillPitta },
        { type: 'item_interaction', itemIds: Object.keys(emptiedInto), options: ['empty-dish', 'empty-bowl', 'empty'], handler: empty },
    ],
};

export default plugin;
