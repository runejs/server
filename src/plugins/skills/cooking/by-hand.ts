import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/** The Cooking level for it, and what a cook below that is told they cannot make: 'a Redberry Pie'. */
type Needs = { level: number; a: string } | { level?: undefined; a?: undefined };
/** What has to be carried for it, and stays, a knife, and what is said without it. */
type With = { tool: string; withoutTool: string } | { tool?: undefined; withoutTool?: undefined };

/** Two items that become a third in the hand. */
export type Recipe = {
    use: string[];
    makes: string;
    /** What is left over beside it, as an emptied bowl. */
    alsoGives?: string[];
    /** One of the two that is a tool, and stays. */
    keeps?: string;
    experience?: number;
    says?: string;
    /** Said in a box with a picture of what is made, not in the chatbox. */
    boxed?: boolean;
} & Needs &
    With;

/** A line in a box to be read before going on. */
export const box = async (player: Player, line: string): Promise<void> => {
    try {
        await dialogue([player], [text => line]);
    } catch {
        // Closed by doing something else, which reads it as well
    }
};

/** Takes one of each, or nothing unless all are there: they may have gone while a question was open. */
export const take = (player: Player, keys: string[]): boolean => {
    if (!keys.every(key => player.inventory.has(key))) {
        return false;
    }
    keys.forEach(key => {
        const { inventory } = player;
        const slot = inventory.findIndex(key);
        const left = inventory.amountInStack(slot) - 1;
        if (left > 0) {
            // One of a stack, as an arrow shaft is
            inventory.set(slot, { ...inventory.items[slot]!, amount: left });
        } else {
            inventory.remove(slot);
        }
    });
    return true;
};

/** Gives one of each; what does not fit is put on the ground for the player. */
export const give = (player: Player, keys: string[]): void => keys.forEach(key => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));

/** Makes one, and says so; false when the cook's level is too low or something is missing. */
export const makeByHand = async (player: Player, recipe: Recipe): Promise<boolean> => {
    if (recipe.level !== undefined && player.skills.getLevel(Skill.COOKING) < recipe.level) {
        await box(player, `You need a Cooking level of ${recipe.level} to make ${recipe.a}.`);
        return false;
    }
    if (recipe.tool && !player.inventory.has(recipe.tool)) {
        player.sendMessage(recipe.withoutTool);
        return false;
    }
    if (
        !take(
            player,
            recipe.use.filter(key => key !== recipe.keeps),
        )
    ) {
        return false;
    }
    give(player, [recipe.makes, ...(recipe.alsoGives ?? [])]);
    if (recipe.experience) {
        player.skills.addExp(Skill.COOKING, recipe.experience);
    }
    const { says } = recipe;
    if (says && recipe.boxed) {
        void dialogue([player], [item => [gameId(recipe.makes), says]]).catch(() => undefined);
    } else if (says) {
        player.sendMessage(says);
    }
    return true;
};
