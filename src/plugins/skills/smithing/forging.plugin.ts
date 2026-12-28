import type { ItemInteractionActionHook } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnObjectActionHook, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { Stage, stageOf } from '@plugins/quests/the-tourist-trap/stages';
import {
    ANVIL_WIDGET,
    type Metal,
    anvilIds,
    barMetals,
    furnaceBars,
    metalDetails,
    screenContainers,
    screenLayers,
    smithable,
    smithables,
} from '@plugins/skills/smithing/forging-constants';
import type { Smithable } from '@plugins/skills/smithing/forging-types';

/** `human_smithing`, and the anvil_4 synth Lost City 377 plays with it (the 435's seqs carry no frame sounds). */
export const HAMMER_ANIMATION = 898;
export const ANVIL_SOUND = 2721;

/**
 * The hammer swings on the choice, the first item comes three ticks later, and one every five after that, the
 * animation starting again with each item that has another to follow (OSRS cap1102 t4485→4488, 4493, 4498…,
 * cap801 t580→583). Lost City 377 has the first item at two ticks, citing an old video: the OSRS captures are the
 * higher source, and the 2006 spacing of the first item awaits one of its own (review NS-SM-9).
 */
export const FORGE_FIRST_TICKS = 3;
export const FORGE_CYCLE_TICKS = 5;
/** The restarted swing's delay in client cycles, as the OSRS captures send it with each item. */
const RESTART_DELAY = 15;

/** Varps screen 312's label scripts read: bars held, the shifted level, darts learned (Lost City 377's names). */
const SMITHBARS_VARP = 210;
const MODIFIED_SMITH_VARP = 211;
const DARTS_LEARNED_VARP = 261;

const DEATH_PLATEAU = 'rs:death_plateau';

const completed = (player: Player, questId: string): boolean => player.quests.some(quest => quest.questId === questId && quest.complete);

/** Darts are taught in the middle of The Tourist Trap; claws are on the screen once Death Plateau is done (Lost City 377). */
const learnedDarts = (player: Player): boolean => stageOf(player) >= Stage.learnedDarts;
const knowsClaws = (player: Player): boolean => completed(player, DEATH_PLATEAU);

const barsHeld = (player: Player, smithable: Smithable): number => player.inventory.findAll(smithable.ingredient.itemId).length;

const barName = (smithable: Smithable): string => `${(findItem(smithable.ingredient.itemId)?.name ?? 'bar').toLowerCase()}s`;

/**
 * Swings the hammer with the anvil's sound, which begins with the movement, however late that begins: by the 435 cache its blows lie 0.34, 0.74,
 * 1.24 and 1.60 s into the sound, and the hammer is down at 0.40, 0.82, 1.24 and 1.66 s of the movement.
 */
const swing = (player: Player, delay = 0): void => {
    player.playAnimation({ id: HAMMER_ANIMATION, delay });
    player.outgoingPackets.playSound(ANVIL_SOUND, 1, delay);
};

/**
 * Item after item until the asked-for amount is made, the bars run out ("You don't have enough iron bars to make
 * any more."), or something interrupts the player. Lost City 377's smithing_anvil, on the OSRS spacing. Levels are told after the last.
 */
export const forge = (player: Player, smithable: Smithable, amount: number): Promise<void> =>
    player.tellsLevelsAfter(() => hammer(player, smithable, amount));

const hammer = async (player: Player, smithable: Smithable, amount: number): Promise<void> => {
    swing(player);
    for (let forged = 0; forged < amount; forged++) {
        try {
            await player.tickQueue.requestTicks({ ticks: forged === 0 ? FORGE_FIRST_TICKS : FORGE_CYCLE_TICKS, type: QueueType.WEAK });
        } catch {
            return;
        }
        if (barsHeld(player, smithable) < smithable.ingredient.amount) {
            return;
        }

        for (let i = 0; i < smithable.ingredient.amount; i++) {
            player.removeFirstItem(smithable.ingredient.itemId);
        }
        player.giveItem({ itemId: smithable.item.itemId, amount: smithable.item.amount });
        player.skills.addExp(Skill.SMITHING, smithable.experience);
        if (smithable.made) {
            player.sendMessage(`You hammer the ${smithable.metal} and make ${smithable.made}.`);
        }

        if (forged + 1 >= amount) {
            return;
        }
        // Said where the next swing would start: Lost City has it three ticks after the item, where its own next
        // swing starts; its tick on the OSRS spacing awaits a source
        if (barsHeld(player, smithable) < smithable.ingredient.amount) {
            void player.sendMessage(`You don't have enough ${barName(smithable)} to make any more.`, true);
            return;
        }
        swing(player, RESTART_DELAY);
    }
};

/**
 * The checks of a make link, in Lost City 377's order (attempt_smithing): darts before The Tourist Trap, then the
 * bars, then the level, each a mesbox. Returns whether the player may start.
 */
export const canForge = (player: Player, smithable: Smithable): boolean => {
    if (smithable.gate === 'darts' && !learnedDarts(player)) {
        void player.sendMessage("You're not sure how to make darts yet.", true);
        return false;
    }
    // Claws are not on the screen until Death Plateau is done
    if (smithable.gate === 'claws' && !knowsClaws(player)) {
        return false;
    }
    if (barsHeld(player, smithable) < smithable.ingredient.amount) {
        if (smithable.made) {
            void player.sendMessage(`You don't have enough ${barName(smithable)} to make ${smithable.made}.`, true);
        }
        return false;
    }
    if (!player.skills.hasLevel(Skill.SMITHING, smithable.level)) {
        if (smithable.levelFailure) {
            void player.sendMessage(`You need a Smithing level of ${smithable.level} to make ${smithable.levelFailure}.`, true);
        }
        return false;
    }
    return true;
};

/** The label of the box that holds a lantern's frame: the oil lantern's of iron, the bullseye's of steel. */
const LANTERN_LABEL = 171;

/** Whether a product is on the screen for this player and bar. */
const shown = (player: Player, product: string, metal: Metal): boolean =>
    smithable(product, metal) !== null && (product !== 'claws' || knowsClaws(player));

/**
 * A bar on an anvil: the level the bar is worked from, then a hammer (Lost City 377's smithing_anvil_interface), then
 * screen 312 with this bar's products, its labels coloured by the varps its scripts read.
 */
export const openForgingInterface: itemOnObjectActionHandler = ({ player, item, object }) => {
    player.face(new Position(object.x, object.y));

    const metal = barMetals.get(item.itemId);
    if (!metal) {
        return;
    }
    const details = metalDetails[metal];
    const level = player.skills.getLevel(Skill.SMITHING);

    if (level < details.level) {
        const name = (findItem(item.itemId)?.name ?? 'bar').toLowerCase();
        void player.sendMessage(`You need a Smithing level of at least ${details.level} to work ${name}s.`, true);
        return;
    }
    // Lost City's wording; OSRS has "You need a hammer in order to smith here." and 2006's awaits a source (NS-SM-6)
    if (!player.hasItemInInventory(gameId('rs:hammer'))) {
        void player.sendMessage('You need a hammer to work the metal with.', true);
        return;
    }

    player.outgoingPackets.updateClientConfig(SMITHBARS_VARP, player.inventory.findAll(item.itemId).length);
    player.outgoingPackets.updateClientConfig(MODIFIED_SMITH_VARP, details.modifiedLevel(level));
    player.outgoingPackets.updateClientConfig(DARTS_LEARNED_VARP, learnedDarts(player) ? 1 : 0);
    // Varp 262 lights the oil lantern frame's label; what set it in 2006 awaits a source

    player.interfaceState.openWidget(ANVIL_WIDGET, { slot: 'screen' });

    for (const { containerId, size, slots } of screenContainers) {
        const container = new ItemContainer(size);
        container.setAll(
            slots.map(product => (product && shown(player, product, metal) ? smithable(product, metal)!.item : null)),
            false,
        );
        player.outgoingPackets.sendUpdateAllWidgetItems({ widgetId: ANVIL_WIDGET, containerId }, container);
    }
    player.outgoingPackets.updateWidgetString(ANVIL_WIDGET, LANTERN_LABEL, metal === 'steel' ? 'Bullseye lantern' : 'Oil lantern frame');
    for (const { layerId, product } of screenLayers) {
        player.outgoingPackets.toggleWidgetVisibility(ANVIL_WIDGET, layerId, !shown(player, product, metal));
    }
};

/** Make, Make 5, Make 10 on an item box; the fifth column's are "Make set", "Make 5 sets", "Make 10 sets". */
export const amounts: Record<string, number> = {
    make: 1,
    'make-set': 1,
    'make-5': 5,
    'make-5-sets': 5,
    'make-10': 10,
    'make-10-sets': 10,
};

const makeLink = ({ player, itemId, option }: { player: Player; itemId: number; option: string }): void => {
    if (!player.interfaceState.findWidget(ANVIL_WIDGET)) {
        return;
    }
    const smithable = smithables.get(itemId);
    const amount = amounts[option];
    if (!smithable || !amount) {
        return;
    }
    player.interfaceState.closeAllSlots();
    if (!canForge(player, smithable)) {
        return;
    }
    void forge(player, smithable, amount);
};

/** Silver and gold bars on an anvil (Lost City 377, after a 2005 forum quote). */
const furnaceBarOnAnvil: itemOnObjectActionHandler = ({ player }) => {
    void dialogue([player], [player => [Emote.GENERIC, 'Perhaps I should use this in a furnace instead.']]);
};

/** Dragon square shield: the two halves, Smithing 60 and a hammer (Lost City 377's make_dragon_sq). */
export const DRAGON_SQUARE_LEVEL = 60;
export const DRAGON_SQUARE_XP = 75;
/** Lost City's `p_delay(6)` between the two mesboxes, after a video. */
export const DRAGON_SQUARE_P_DELAY = 6;

export const repairDragonSquare: itemOnObjectActionHandler = async ({ player, object }) => {
    player.face(new Position(object.x, object.y));
    const left = gameId('rs:shield_left_half');
    const right = gameId('rs:shield_right_half');
    if (!player.hasItemInInventory(left) || !player.hasItemInInventory(right)) {
        void player.sendMessage('You need to find the other half of this shield in order to repair it.', true);
        return;
    }
    if (!player.skills.hasLevel(Skill.SMITHING, DRAGON_SQUARE_LEVEL)) {
        void player.sendMessage(`You need a Smithing level of at least ${DRAGON_SQUARE_LEVEL} to repair this shield.`, true);
        return;
    }
    if (!player.hasItemInInventory(gameId('rs:hammer'))) {
        void player.sendMessage("You'll need a hammer if you want to attempt to repair this shield.", true);
        return;
    }
    if (
        !(await player.sendMessage(
            "You set to work trying to fix the ancient shield. It's seen some heavy action and needs some serious work doing to it.",
            true,
        ))
    ) {
        return;
    }
    player.interfaceState.closeAllSlots();
    swing(player);
    await player.delayManager.scriptDelay(DRAGON_SQUARE_P_DELAY);
    if (
        !(await player.sendMessage(
            "Even for an experienced armourer it is not an easy task, but eventually it is ready. You have restored the dragon square shield to it's former glory.",
            true,
        ))
    ) {
        return;
    }
    if (player.removeFirstItem(left) === -1 || player.removeFirstItem(right) === -1) {
        return;
    }
    player.giveItem(gameId('rs:dragon_sq_shield'));
    player.skills.addExp(Skill.SMITHING, DRAGON_SQUARE_XP);
};

export default {
    pluginId: 'rs:forging',
    hooks: [
        {
            type: 'item_on_object',
            itemIds: [...barMetals.keys()],
            objectIds: anvilIds,
            walkTo: true,
            cancelOtherActions: true,
            handler: openForgingInterface,
        } as ItemOnObjectActionHook,
        {
            type: 'item_on_object',
            itemIds: furnaceBars,
            objectIds: anvilIds,
            walkTo: true,
            handler: furnaceBarOnAnvil,
        } as ItemOnObjectActionHook,
        {
            type: 'item_on_object',
            itemIds: ['rs:shield_left_half', 'rs:shield_right_half'],
            objectIds: anvilIds,
            walkTo: true,
            handler: repairDragonSquare,
        } as ItemOnObjectActionHook,
        {
            type: 'item_interaction',
            widgets: screenContainers.map(({ containerId }) => ({ widgetId: ANVIL_WIDGET, containerId })),
            itemIds: [...smithables.keys()],
            cancelOtherActions: true,
            handler: makeLink,
        } as ItemInteractionActionHook,
    ],
};
