import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { ButtonActionHook, buttonActionHandler } from '@engine/action/pipe/button.action';
import type { ItemOnObjectActionHook, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import { colors } from '@engine/util/colors';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { furnaceIds, furnacesToUse } from '@plugins/skills/smithing/furnaces';
import { GOLD, IRON, STEEL, oreBars, widgetButtonIds, widgetItems } from '@plugins/skills/smithing/smelting-constants';
import { take } from 'rxjs/operators';
import type { Bar, Smeltable } from './smelting-types';

/**
 * The ores go in with the furnace animation, its sound and a message; four ticks later the bar comes out with the
 * animation again and a second message; the next bar's ores go in the tick after. So a bar every five ticks:
 * cap75 t16722/16726/16727/16731/16732/16736, cap572 t395/399, cap1104 t25077/25081, and Lost City 377's
 * `p_delay(3)` for the first bar.
 */
export const SMELT_PRODUCT_TICKS = 4;
export const SMELT_NEXT_TICKS = 1;

/** Ring of forging: an iron bar never fails while it is worn, and it melts after 140 (Lost City 377, OSRS wiki). */
export const RING_OF_FORGING_CHARGES = 140;
const RING_OF_FORGING = gameId('rs:ring_of_forging');
const RING_OF_FORGING_USED = 'ringOfForging';

/** Goldsmith gauntlets: a gold bar gives 56.2 instead of 22.5 while they are worn (OSRS wiki 2023, Lost City ×2.5). */
export const GOLDSMITH_GAUNTLETS_GOLD_XP = 56.2;
const GOLDSMITH_GAUNTLETS = gameId('rs:goldsmith_gauntlet');

const wears = (player: Player, slot: 'ring' | 'hands', itemId: number): boolean => player.getEquippedItem(slot)?.itemId === itemId;

const hasMaterials = (player: Player, bar: Bar): boolean =>
    bar.ingredients.every(item => player.inventory.findAll(item.itemId).length >= item.amount);

/**
 * Whether the player has the quest a bar needs behind them. Only blurite has one: the 2006 skill guide has it
 * "(after Knight's Sword quest)", so it is smelted once The Knight's Sword is complete, not before and not during
 * (when Thurgo wants the ore whole).
 */
export const questAllows = (player: Player, bar: Bar): boolean =>
    !bar.quest || player.quests.some(quest => quest.questId === bar.quest && quest.complete);

/**
 * A worn ring of forging takes the iron bar's chance away and spends a charge; the last charge melts it. Lost City
 * 377's lose_charge_ring_of_forging, the charges counted on the player.
 */
const spendRingOfForging = (player: Player): void => {
    const used =
        (typeof player.savedMetadata[RING_OF_FORGING_USED] === 'number' ? (player.savedMetadata[RING_OF_FORGING_USED] as number) : 0) + 1;
    if (used < RING_OF_FORGING_CHARGES) {
        player.savedMetadata[RING_OF_FORGING_USED] = used;
        return;
    }
    player.savedMetadata[RING_OF_FORGING_USED] = 0;
    player.equipment.remove(player.equipment.items.findIndex(item => item?.itemId === RING_OF_FORGING));
    player.equipmentChanged();
    player.sendMessage('Your Ring of Forging has melted.');
};

/**
 * The ores out and the bar in: iron fails half the time without a ring of forging ("The ore is too impure and you
 * fail to refine it.", the ore lost and no experience), as the OSRS wiki and Lost City 377 have it.
 */
const retrieveBar = (player: Player, bar: Bar): void => {
    for (const item of bar.ingredients) {
        for (let i = 0; i < item.amount; i++) {
            player.removeFirstItem(item.itemId);
        }
    }

    if (bar === IRON) {
        if (wears(player, 'ring', RING_OF_FORGING)) {
            spendRingOfForging(player);
        } else if (random() < 0.5) {
            player.sendMessage('The ore is too impure and you fail to refine it.');
            return;
        }
    }

    const experience = bar === GOLD && wears(player, 'hands', GOLDSMITH_GAUNTLETS) ? GOLDSMITH_GAUNTLETS_GOLD_XP : bar.experience;
    player.skills.addExp(Skill.SMITHING, experience);
    player.giveItem(bar.barId);
    if (bar.productMessage) {
        player.sendMessage(bar.productMessage);
    }
};

/**
 * Bar after bar, five ticks apart, until the asked-for amount is made, the ore runs out, or something interrupts
 * the player. The first bar refuses with a mesbox: the level first, then the ores (Lost City 377's smelt_ore).
 */
export const smelt = async (player: Player, smeltable: Smeltable, amount: number): Promise<void> => {
    const { bar } = smeltable;

    if (!questAllows(player, bar)) {
        // UNVERIFIED (CQ-14): that the quest is needed is the 435's own skill guide's; the words are ours. A video or a guide of
        // 2006-07 with the refusal would settle them
        void player.sendMessage(`You need to complete ${questMap[bar.quest!]?.name ?? 'a quest'} to smelt blurite bars.`, true);
        return;
    }

    for (let smelted = 0; smelted < amount; smelted++) {
        if (!player.skills.hasLevel(Skill.SMITHING, bar.requiredLevel)) {
            if (bar.levelFailure) {
                void player.sendMessage(bar.levelFailure, true);
            }
            return;
        }

        if (!hasMaterials(player, bar)) {
            // A one-ore bar's refusal awaits a source (Lost City has none; review SM-8)
            if (smelted === 0 && bar.processFailure) {
                void player.sendMessage(bar.processFailure, true);
            } else if (smelted > 0 && bar.outOfOre && !player.inventory.has(bar.ingredients[0].itemId)) {
                player.sendMessage(bar.outOfOre);
            }
            return;
        }

        if (skillTurnTaken(player, { work: 'smelting' })) {
            return;
        }

        player.playAnimation(animationIds.smelting);
        player.outgoingPackets.playSound(soundIds.smelting);
        if (bar.processMessage) {
            player.sendMessage(bar.processMessage);
        }

        try {
            await player.tickQueue.requestTicks({ ticks: SMELT_PRODUCT_TICKS, type: QueueType.BATCH });
        } catch {
            return;
        }

        if (!hasMaterials(player, bar)) {
            return;
        }
        // The animation starts again as the bar comes out, failed or not (cap75 t16726, cap1102 t4236)
        player.playAnimation(animationIds.smelting);
        retrieveBar(player, bar);

        if (smelted + 1 < amount) {
            try {
                await player.tickQueue.requestTicks({ ticks: SMELT_NEXT_TICKS, type: QueueType.BATCH });
            } catch {
                return;
            }
        }
    }
};

export const openSmeltingInterface: objectInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(widgets.furnace.widgetId, {
        slot: 'chatbox',
    });
    loadSmeltingInterface(player);
};

/**
 * Each bar's model: the cache gives all nine the plain bar model (2408) without its metal's colours. Every title but
 * blurite's is coloured by the cache's own script (red until the Smithing level passes the bar's); blurite's has none,
 * so it is coloured here by its level and quest (what the 2006 server sent for it awaits a source, NS-SM-2).
 */
const loadSmeltingInterface = (player: Player): void => {
    widgetItems.forEach(item => {
        player.outgoingPackets.setItemOnWidget(widgets.furnace.widgetId, item.slot.modelId, item.bar.barId, 125);
        if (item.bar.quest) {
            const canSmelt = player.skills.hasLevel(Skill.SMITHING, item.bar.requiredLevel) && questAllows(player, item.bar);
            player.modifyWidget(widgets.furnace.widgetId, {
                childId: item.slot.titleId,
                textColor: canSmelt ? colors.black : colors.red,
            });
        }
    });
};

export const buttonClicked: buttonActionHandler = details => {
    // Check if player might be spawning widget clientside
    // TODO - this should be handled by the engine
    if (!details.player.interfaceState.findWidget(widgets.furnace.widgetId)) {
        return;
    }

    const smeltable = widgetButtonIds.get(details.buttonId);
    if (!smeltable) {
        return;
    }

    details.player.interfaceState.closeAllSlots();

    if (!smeltable.takesInput) {
        void smelt(details.player, smeltable, smeltable.count);
        return;
    }

    const numericInputSubscription = details.player.numericInputEvent.subscribe(number => {
        interruptedSubscription.unsubscribe();
        numericInputSubscription.unsubscribe();

        void smelt(details.player, smeltable, number);
    });

    const interruptedSubscription = details.player.interrupted$.pipe(take(1)).subscribe(() => {
        numericInputSubscription.unsubscribe();
    });

    details.player.outgoingPackets.showNumberInputDialogue();
};

/** Cannonballs: Smithing 35, Dwarf Cannon done and an ammo mould (Lost City 377's smelt_cannonballs, its OSRS refusals). */
export const CANNONBALL_LEVEL = 35;
const CANNON_QUEST = 'rs:dwarf_cannon';
/** 22 Jun 2005: "The experience received when smelting cannonballs was reduced from 37.5 to 25.6 xp." (RS wiki). */
export const CANNONBALL_XP = 25.6;
/**
 * The `p_delay`s between the four steps of a casting, as Lost City 377 has them (T, T+5, T+6, T+9, the player held
 * throughout). Lost City notes the first is two ticks shorter in OSRS; the 2006 spacing awaits a source (review
 * NS-SM-4), as does whether a casting repeats.
 */
export const CANNONBALL_P_DELAYS = [4, 0, 2] as const;
const PICK_UP_ANIMATION = 827;

/**
 * A steel bar used on a furnace with an ammo mould held: the bar heated, poured, cooled and four cannonballs taken
 * from the mould.
 */
export const smeltCannonballs: itemOnObjectActionHandler = async ({ player }) => {
    if (!player.skills.hasLevel(Skill.SMITHING, CANNONBALL_LEVEL)) {
        player.sendMessage(`You need a Smithing level of ${CANNONBALL_LEVEL} to make cannonballs.`);
        return;
    }
    // Jagex's manual, article 1896 (2 November 2006): "Cannonballs are only smithable upon completion of the Dwarf Cannon Quest."
    // UNVERIFIED (CQ-122): the words. A film or recording of a bar used without the quest would settle them
    if (questProgressOf(player, CANNON_QUEST) !== 'complete') {
        player.sendMessage('You need to complete Dwarf Cannon to make cannonballs.');
        return;
    }
    if (!player.hasItemInInventory(gameId('rs:ammo_mould'))) {
        player.sendMessage('You need a cannonball mould to make cannonballs.');
        return;
    }
    if (!player.hasItemInInventory(gameId('rs:steel_bar'))) {
        return;
    }
    if (skillTurnTaken(player, { work: 'cannonballs' })) {
        return;
    }

    player.sendMessage('You heat the steel bar into a liquid state.');
    player.playAnimation(animationIds.smelting);
    player.outgoingPackets.playSound(soundIds.smelting);
    await player.delayManager.scriptDelay(CANNONBALL_P_DELAYS[0]);
    player.sendMessage('You pour the molten metal into your cannonball mould.');
    player.playAnimation(PICK_UP_ANIMATION);
    await player.delayManager.scriptDelay(CANNONBALL_P_DELAYS[1]);
    player.sendMessage('The molten metal cools slowly to form 4 cannonballs.');
    await player.delayManager.scriptDelay(CANNONBALL_P_DELAYS[2]);
    player.playAnimation(PICK_UP_ANIMATION);
    player.sendMessage('You remove the cannonballs from the mould.');
    if (player.removeFirstItem(gameId('rs:steel_bar')) === -1) {
        return;
    }
    player.giveItem({ itemId: gameId('rs:cannonball'), amount: 4 });
    player.skills.addExp(Skill.SMITHING, CANNONBALL_XP);
};

/**
 * An ore used on a furnace smelts one bar; coal, or iron with the coal and the level for it, makes steel.
 *
 * UNVERIFIED (SM-1): Lost City 377's `smelt_ore`, which is 2004's. Whether 2006 opened screen 311 here instead is unknown; a
 * 2005-07 video of an ore used on a furnace would settle it. Blurite, which that game had no bar of, goes as the others do (QE-5).
 */
export const smeltOre: itemOnObjectActionHandler = async ({ player, item }) => {
    const steel =
        item.itemId === IRON.ingredients[0].itemId &&
        hasMaterials(player, STEEL) &&
        player.skills.hasLevel(Skill.SMITHING, STEEL.requiredLevel);
    const bar = steel ? STEEL : oreBars.get(item.itemId);
    if (bar) {
        await smelt(player, { takesInput: false, count: 1, bar }, 1);
    }
};

/** Elemental ore on any other furnace (Lost City 377's furnace use). */
const elementalOre: itemOnObjectActionHandler = ({ player }) => {
    player.sendMessage('This furnace is not hot enough to smelt elemental ore.');
};

export default {
    pluginId: 'rs:smelting',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: furnaceIds,
            options: ['smelt'],
            walkTo: true,
            handler: openSmeltingInterface,
        } as ObjectInteractionActionHook,
        {
            type: 'button',
            widgetId: widgets.furnace.widgetId,
            buttonIds: Array.from(widgetButtonIds.keys()),
            handler: buttonClicked,
        } as ButtonActionHook,
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: [...oreBars.keys()],
            walkTo: true,
            // Lost City 377's smelt_ore; the other things a furnace is used for wait nothing there
            scriptArriveDelay: true,
            handler: smeltOre,
        } as ItemOnObjectActionHook,
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: 'rs:steel_bar',
            walkTo: true,
            handler: smeltCannonballs,
        } as ItemOnObjectActionHook,
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: 'rs:elemental_ore',
            walkTo: true,
            handler: elementalOre,
        } as ItemOnObjectActionHook,
    ],
};
