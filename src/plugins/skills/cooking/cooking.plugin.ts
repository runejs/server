import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote, MAKE_ALL, type SelectableItem, dialogue, itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Position } from '@engine/world/position';
import { give, take } from './by-hand';
import {
    type CookingSource,
    type Food,
    LUMBRIDGE_RANGE,
    chosenFood,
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
/**
 * The ticks before each food of a batch, as the OSRS recordings have them: the first three after the box that asks how
 * many opened, or at once for a choice made later than that (all 53 measured); three to the second (38 of 39), four to
 * every one after (510 of 510).
 */
const FIRST_TICKS = 3;
const SECOND_TICKS = 3;
const NEXT_TICKS = 4;

const COOKS_ASSISTANT = 'rs:cooks_assistant';
const LUMBRIDGE_COOK = 'rs:lumbridge_castle_cook';
const COOKING_GAUNTLETS = 'rs:cooking_gauntlets';

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.BATCH });
        return true;
    } catch {
        return false;
    }
};

/** The Lumbridge cook's word, when the range is used before Cook's Assistant is done and he is by it. */
const refuseLumbridgeRange = async (player: Player): Promise<void> => {
    const cook = activeWorld.npcList.find(npc => npc?.key === LUMBRIDGE_COOK && npc.position.withinInteractionDistance(player.position, 5));
    if (cook) {
        // UNVERIFIED (CK-20): Lost City's words; the OSRS transcript has 'Hey, who said you could use that?'. A 2005-07 video
        // would settle it
        await dialogue([player, { npc: cook, key: 'cook' }], [cook => [Emote.ANGRY, 'Hey! Who said you could use that?']]);
    }
};

/** Whether the fire or range is still there: a fire burns out under the food. */
const stillThere = (player: Player, objectId: number, position: Position): boolean =>
    activeWorld.findObjectAtLocation(player, objectId, position).object !== null;

/**
 * Cooks `amount` of a raw food, one after another: the animation, the sound, and the food cooked (with experience) or
 * burnt, as the stat roll falls, all come on the one tick. Stops when the raw food runs out, which is said, when the fire
 * goes, or when the player does something else.
 */
const cookAll = async (
    player: Player,
    food: Food,
    raw: string,
    source: CookingSource,
    lumbridge: boolean,
    where: { objectId: number; position: Position },
    amount: number,
): Promise<void> => {
    const cookedName = findItem(food.cooked!)?.name ?? 'food';
    const lines = cookingLines(food, source, cookedName);
    for (let cooked = 0; cooked < amount; cooked++) {
        if (cooked > 0 && !(await wait(player, cooked === 1 ? SECOND_TICKS : NEXT_TICKS))) {
            return;
        }
        if (!stillThere(player, where.objectId, where.position)) {
            return;
        }
        if (food.needsRoom && player.inventory.isFull()) {
            // On film, over a gnome tray (11 August 2008, YouTube YOT-7UWy57M)
            player.sendMessage("You don't have enough inventory space.");
            return;
        }
        if (player.inventory.has(gameId(raw)) && skillTurnTaken(player, { work: 'cooking' })) {
            return;
        }
        if (!take(player, [raw])) {
            player.sendMessage(`You don't have any more ${cookedName.toLowerCase()} to cook.`);
            return;
        }
        if (lines.cooking) {
            player.sendMessage(lines.cooking);
        }
        player.playAnimation(source === 'fire' ? FIRE_ANIMATION : RANGE_ANIMATION);
        player.playSound(FRY_SOUND);

        const odds = cookingOdds(food, source, { lumbridge, gauntlets: player.equipment.has(gameId(COOKING_GAUNTLETS)) });
        if (cooks(player.skills.getLevel(Skill.COOKING), odds)) {
            give(player, [food.cooked!]);
            player.skills.addExp(Skill.COOKING, food.experience ?? 0);
            if (lines.cooked) {
                player.sendMessage(lines.cooked);
            }
        } else if (food.burnt) {
            give(player, [food.burnt]);
            if (lines.burnt) {
                player.sendMessage(lines.burnt);
            }
        }
        if (food.also) {
            give(player, [food.also]);
        }
    }
};

/** An item as a chatbox that asks about it shows it. */
const asked = (key: string): SelectableItem => ({ itemId: gameId(key), itemName: findItem(key)!.name });

/**
 * A raw food used on a fire or a range: refused with the game's reason where it cannot be cooked there; otherwise one
 * cooks at once, and more ask "How many would you like to cook?" (1, 5, X, All). Meat on a range, which can be dried for
 * sinew too, always asks "What would you like to make?" (1, 5, 10, X of either).
 */
export const useOnSource: itemOnObjectActionHandler = async ({ player, item, object, position }) => {
    const source = sourceOf(object.objectId);
    const key = findItem(item.itemId)?.key;
    const usual = key ? foodFor(key) : undefined;
    if (!source || !usual) {
        return;
    }
    const lumbridge = object.objectId === LUMBRIDGE_RANGE;
    if (lumbridge && !player.hasQuestRequirement(COOKS_ASSISTANT)) {
        await refuseLumbridgeRange(player);
        return;
    }

    const food = await chosenFood(player, key!, usual);
    if (!food) {
        return;
    }
    const cookedName = food.cooked ? (findItem(food.cooked)?.name ?? '') : '';
    const refusal = cookingRefusal(food, source, player.skills.getLevel(Skill.COOKING), cookedName);
    if (refusal) {
        await dialogue([player], [text => refusal]);
        return;
    }

    let amount = 1;
    let making = food;
    // Of a stack, as raw swamp paste is, each one counts
    const held = player.inventory.amount(item.itemId);
    const or = source === 'range' ? food.orOnRange : undefined;
    if (held > 1 || or) {
        const opened = player.tickQueue.currentTick;
        try {
            const choice = await (or
                ? itemSelectionDialogue(player, 'MAKING', [asked(food.cooked!), asked(or.cooked!)])
                : itemSelectionDialogue(player, 'COOKING', [asked(key!)]));
            ({ amount } = choice);
            making = or && choice.itemId === gameId(or.cooked!) ? or : food;
        } catch {
            // The chatbox was closed, or the player did something else
            return;
        }
        // All is what is held, so it never runs out; five or a number may
        amount = amount === MAKE_ALL ? held : amount;
        // The choice is played in the coming tick, which the player's clock has not counted yet; a wait counts from there
        const chosen = player.tickQueue.currentTick + 1;
        const left = opened + FIRST_TICKS - chosen;
        if (left >= 0 && !(await wait(player, left))) {
            return;
        }
    }
    await cookAll(player, making, key!, source, lumbridge, { objectId: object.objectId, position }, amount);
};

export default {
    pluginId: 'rs:cooking',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: cookingSourceIds().map(id => `rs:object/${id}`),
            itemIds: cookableKeys(),
            walkTo: true,
            // Two ticks after the last step, all ten recorded (OSRS cap90 t6011, cap1718 t7580, cap3276 t10197)
            scriptArriveDelay: true,
            handler: useOnSource,
        },
    ],
};
