import type { ButtonActionHook, buttonActionHandler } from '@engine/action/pipe/button.action';
import type {
    ObjectInteractionAction,
    ObjectInteractionActionHook,
    objectInteractionActionHandler,
} from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { colors } from '@engine/util/colors';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import { objectIds } from '@engine/world/config/object-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { widgetButtonIds, widgetItems } from '@plugins/skills/smithing/smelting-constants';
import { take } from 'rxjs/operators';
import type { Smeltable } from './smelting-types';

/**
 * One bar every three ticks.
 */
export const SMELT_CYCLE_TICKS = 3;

const hasMaterials = (player: Player, smeltable: Smeltable): boolean =>
    smeltable.bar.ingredients.every(item => {
        const itemIndex = player.inventory.findIndex(item);
        return itemIndex !== -1 && player.inventory.amountInStack(itemIndex) >= item.amount;
    });

/**
 * Bar after bar, three ticks apart, until the asked-for amount is made, the ore runs out, or something interrupts
 * the player.
 */
export const smelt = async (player: Player, smeltable: Smeltable, amount: number): Promise<void> => {
    const { bar } = smeltable;
    const barItem = findItem(bar.barId);
    if (!barItem) {
        player.sendMessage(`Could not find item with id ${bar.barId}. Please tell a dev.`);
        return;
    }

    for (let smelted = 0; smelted < amount; smelted++) {
        if (!hasMaterials(player, smeltable)) {
            player.sendMessage(`You don't have enough ${barItem.name.toLowerCase()}.`, true);
            break;
        }

        if (!player.skills.hasLevel(Skill.SMITHING, bar.requiredLevel)) {
            player.sendMessage(`You need a smithing level of ${bar.requiredLevel} to smelt ${barItem.name.toLowerCase()}s.`, true);
            break;
        }

        for (const item of bar.ingredients) {
            for (let i = 0; i < item.amount; i++) {
                player.removeFirstItem(item.itemId);
            }
        }

        player.giveItem(bar.barId);
        player.skills.addExp(Skill.SMITHING, bar.experience);
        player.playAnimation(animationIds.smelting);
        player.outgoingPackets.playSound(soundIds.smelting, 5);

        if (smelted + 1 < amount) {
            try {
                await player.tickQueue.requestTicks({ ticks: SMELT_CYCLE_TICKS, type: QueueType.WEAK });
            } catch {
                break;
            }
        }
    }
};

export const openSmeltingInterface: objectInteractionActionHandler = details => {
    details.player.interfaceState.openWidget(widgets.furnace.widgetId, {
        slot: 'chatbox',
    });
    loadSmeltingInterface(details);
};

// We need to tell the widget what the bars actually look like.
const loadSmeltingInterface = (details: ObjectInteractionAction) => {
    const theKnightsSwordQuest = details.player.quests.find(quest => quest.questId === 'theKnightsSword');

    // Send the items to the widget.
    widgetItems.forEach(item => {
        details.player.outgoingPackets.setItemOnWidget(widgets.furnace.widgetId, item.slot.modelId, item.bar.barId, 125);
        if (!details.player.skills.hasLevel(Skill.SMITHING, item.bar.requiredLevel)) {
            details.player.modifyWidget(widgets.furnace.widgetId, { childId: item.slot.titleId, textColor: colors.red });
        } else {
            details.player.modifyWidget(widgets.furnace.widgetId, { childId: item.slot.titleId, textColor: colors.black });
        }

        // TODO (Jameskmonger) I don't think that this logic is correct.. it targets all items, not just those related to the quest.
        // Check if the player has completed 'The Knight's Sword' quest, even if the level is okay.
        if (Boolean(item.bar.quest) && (!theKnightsSwordQuest || theKnightsSwordQuest.complete)) {
            details.player.modifyWidget(widgets.furnace.widgetId, { childId: item.slot.titleId, textColor: colors.red });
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

    // TODO (Jameskmonger) check for quest-specific items, e.g. the knights sword
    // const theKnightsSwordQuest: PlayerQuest = details.player.quests.find(quest => quest.questId === 'theKnightsSword');
    // if (bar.quest !== undefined && (theKnightsSwordQuest == undefined || theKnightsSwordQuest.complete)) {
    //     details.player.sendMessage(`You need to complete The Knight's Sword quest first.`, true);
    //     return;
    // }

    if (!smeltable) {
        details.player.sendMessage(`Could not find smeltable for button id ${details.buttonId}. Please tell a dev.`);
        return;
    }

    details.player.interfaceState.closeAllSlots();

    if (!smeltable.takesInput) {
        smelt(details.player, smeltable, smeltable.count);
        return;
    }

    const numericInputSubscription = details.player.numericInputEvent.subscribe(number => {
        interruptedSubscription.unsubscribe();
        numericInputSubscription.unsubscribe();

        smelt(details.player, smeltable, number);
    });

    const interruptedSubscription = details.player.interrupted$.pipe(take(1)).subscribe(() => {
        numericInputSubscription.unsubscribe();
    });

    details.player.outgoingPackets.showNumberInputDialogue();
};

export default {
    pluginId: 'rs:smelting',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [objectIds.furnace, 'rs:object/11666'],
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
    ],
};
