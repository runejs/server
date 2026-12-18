import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Position } from '@engine/world/position';
import {
    type CookingSource,
    type Food,
    LUMBRIDGE_RANGE,
    cookableKeys,
    cookingLines,
    cookingOdds,
    cookingRefusal,
    cookingSourceIds,
    cooks,
    foodFor,
    sourceOf,
} from './cooking';

/** `human_firecooking` on a fire; `human_cooking` on a range (OSRS; 2004scape uses the pottery wheel's). */
const FIRE_ANIMATION = 897;
const RANGE_ANIMATION = 896;
/** `fry`. */
const FRY_SOUND = 2577;
/** The food is done a tick after it goes on; the next goes on four ticks after the last. */
const COOK_TICKS = 1;
const NEXT_TICKS = 4;

const COOKS_ASSISTANT = 'rs:cooks_assistant';
const LUMBRIDGE_COOK = 'rs:lumbridge_castle_cook';
const COOKING_GAUNTLETS = 'rs:cooking_gauntlets';

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/** The Lumbridge cook's word, when the range is used before Cook's Assistant is done and he is by it. */
const refuseLumbridgeRange = async (player: Player): Promise<void> => {
    const cook = activeWorld.npcList.find(npc => npc?.key === LUMBRIDGE_COOK && npc.position.withinInteractionDistance(player.position, 5));
    if (cook) {
        await dialogue([player, { npc: cook, key: 'cook' }], [cook => [Emote.ANGRY, 'Hey! Who said you could use that?']]);
    }
};

/** Whether the fire or range is still there: a fire burns out under the food. */
const stillThere = (player: Player, objectId: number, position: Position): boolean =>
    activeWorld.findObjectAtLocation(player, objectId, position).object !== null;

/**
 * Cooks `amount` of a raw food, one after another: each goes on with its line, animation and sound, and comes off a
 * tick later cooked (with experience) or burnt, as the stat roll falls. Stops when the raw food runs out, the fire
 * goes, or the player does something else.
 */
const cookAll = async (
    player: Player,
    food: Food,
    rawId: number,
    source: CookingSource,
    lumbridge: boolean,
    where: { objectId: number; position: Position },
    amount: number,
): Promise<void> => {
    const cookedName = findItem(food.cooked!)?.name ?? 'food';
    const lines = cookingLines(food, source, cookedName);
    for (let cooked = 0; cooked < amount; cooked++) {
        if (!player.inventory.has(rawId) || !stillThere(player, where.objectId, where.position)) {
            return;
        }
        if (lines.cooking) {
            player.sendMessage(lines.cooking);
        }
        player.playAnimation(source === 'fire' ? FIRE_ANIMATION : RANGE_ANIMATION);
        player.playSound(FRY_SOUND, 10);
        if (!(await wait(player, COOK_TICKS)) || player.removeFirstItem(rawId) === -1) {
            return;
        }

        const odds = cookingOdds(food, source, { lumbridge, gauntlets: player.equipment.has(gameId(COOKING_GAUNTLETS)) });
        if (cooks(player.skills.getLevel(Skill.COOKING), odds)) {
            player.giveItem(gameId(food.cooked!));
            player.skills.addExp(Skill.COOKING, food.experience ?? 0);
            if (lines.cooked) {
                player.sendMessage(lines.cooked);
            }
        } else if (food.burnt) {
            player.giveItem(gameId(food.burnt));
            if (lines.burnt) {
                player.sendMessage(lines.burnt);
            }
        }
        if (food.also) {
            player.giveItem(gameId(food.also));
        }

        if (cooked + 1 < amount && !(await wait(player, NEXT_TICKS - COOK_TICKS))) {
            return;
        }
    }
};

/**
 * A raw food used on a fire or a range: refused with the game's reason where it cannot be cooked there; otherwise one
 * cooks at once, and more ask "How many would you like to cook?" (1, 5, X, All).
 */
export const useOnSource: itemOnObjectActionHandler = async ({ player, item, object, position }) => {
    const source = sourceOf(object.objectId);
    const key = findItem(item.itemId)?.key;
    const food = key ? foodFor(key) : undefined;
    if (!source || !food) {
        return;
    }
    const lumbridge = object.objectId === LUMBRIDGE_RANGE;
    if (lumbridge && !player.hasQuestRequirement(COOKS_ASSISTANT)) {
        await refuseLumbridgeRange(player);
        return;
    }

    const cookedName = food.cooked ? (findItem(food.cooked)?.name ?? '') : '';
    const refusal = cookingRefusal(food, source, player.skills.getLevel(Skill.COOKING), cookedName);
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }

    let amount = 1;
    if (player.inventory.findAll(item.itemId).length > 1) {
        try {
            const raw = findItem(item.itemId)!;
            amount = (await itemSelectionDialogue(player, 'COOKING', [{ itemId: item.itemId, itemName: raw.name }])).amount;
        } catch {
            // The chatbox was closed, or the player did something else
            return;
        }
    }
    await cookAll(player, food, item.itemId, source, lumbridge, { objectId: object.objectId, position }, amount);
};

export default {
    pluginId: 'rs:cooking',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: cookingSourceIds().map(id => `rs:object/${id}`),
            itemIds: cookableKeys(),
            walkTo: true,
            handler: useOnSource,
        },
    ],
};
