import type { ItemOnObjectAction, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
/**
 * @Author NickNick
 */
import { altars, getEntityByAttr, getEntityIds, runes, talismans } from '@plugins/skills/runecrafting/runecrafting-constants';
import type { RunecraftingAltar } from '@plugins/skills/runecrafting/runecrafting-types';
import { logger } from '@runejs/common';

const enterAltar: itemOnObjectActionHandler = (details: ItemOnObjectAction) => {
    const { player, object, item } = details;
    const altar = getEntityByAttr(altars, 'entranceId', object.objectId);
    const rune = getEntityByAttr(runes, 'altar.entranceId', object.objectId);

    if (!altar) {
        logger.error(`No altar [entrance] found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    if (!rune) {
        logger.error(`No rune found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    // Every ruins has its talisman; the elemental talisman also opens the four elements' (OSRS wiki: Elemental talisman)
    const talismanId = rune.talisman?.id;
    const elemental = [gameId('rs:air_talisman'), gameId('rs:water_talisman'), gameId('rs:earth_talisman'), gameId('rs:fire_talisman')];
    const fits =
        item.itemId === talismanId ||
        (item.itemId === gameId('rs:elemental_talisman') && talismanId !== undefined && elemental.includes(talismanId));
    if (!fits) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    void finishEnterAltar(player, item, altar);
};

/** A ruins or portal teleport's sound: teleport_all, once (OSRS recordings 90, 1858 and 1549). */
const TELEPORT_SOUND = 200;
/** The player stoops to the ruins with the talisman: human_pickupfloor (OSRS recording 90). */
const HOLD_TALISMAN_ANIMATION = 827;
/** The talisman is held up on one tick and the player is in the temple two ticks later (OSRS recording 90). */
const TALISMAN_TELEPORT_TICKS = 2;
const FORCE_MESSAGE = 'You feel a powerful force take hold of you...';

const anyOf = (positions: Position[]): Position => positions[randomBetween(0, positions.length - 1)];

async function finishEnterAltar(player: Player, item: Item, altar: RunecraftingAltar): Promise<void> {
    const talisman = findItem(item.itemId);

    if (!talisman) {
        logger.error(`No talisman found for runecrafting altar plugin: ${item.itemId}`);
        return;
    }

    // OSRS sends both lines as one message with a line break; the 435's chatbox has none, so two lines
    player.playAnimation(HOLD_TALISMAN_ANIMATION);
    player.playSound(TELEPORT_SOUND);
    // The capital is on film for the Fire Talisman (video KIuXgWDMYbk, 5 June 2006, at 0:08) and the Nature Talisman
    // (Z1WZC3jBdpA, 27 October 2006, at 0:23); the others follow them
    player.sendMessage(`You hold the ${talisman.name.replace('talisman', 'Talisman')} towards the mysterious ruins.`);
    player.sendMessage(FORCE_MESSAGE);
    await player.tickQueue.requestTicks({ ticks: TALISMAN_TELEPORT_TICKS, type: QueueType.STRONG });
    player.teleport(anyOf(altar.entrances));
}

/**
 * The ruins' Enter: the 435's ruins are multilocs on a bit of varp 491 each, whose second form, shown while the
 * temple's tiara is worn, has Enter. In on the same tick, without the stoop (OSRS recording 1858).
 */
const enterWithTiara: objectInteractionActionHandler = ({ player, object }: ObjectInteractionAction) => {
    const altar = getEntityByAttr(altars, 'entranceId', object.objectId);
    if (!altar) {
        logger.error(`No altar [tiara entrance] found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }
    player.playSound(TELEPORT_SOUND);
    player.sendMessage(FORCE_MESSAGE);
    player.teleport(anyOf(altar.entrances));
};

const exitAltar: objectInteractionActionHandler = (details: ObjectInteractionAction) => {
    const { player, object } = details;
    const altar = getEntityByAttr(altars, 'portalId', object.objectId);

    if (!altar) {
        logger.error(`No altar [exit] found for runecrafting altar plugin: ${object.objectId}`);
        return;
    }

    // Through the portal on the same tick (OSRS recording 1549)
    player.playSound(TELEPORT_SOUND);
    player.sendMessage('You step through the portal...');
    player.teleport(anyOf(altar.exits));
};

export default {
    pluginId: 'rs:runecrafting_altars',
    hooks: [
        {
            type: 'item_on_object',
            itemIds: getEntityIds(talismans, 'id'),
            objectIds: getEntityIds(altars, 'entranceId'),
            walkTo: true,
            // Held up two ticks after the last step, 20 of the 20 recorded (OSRS cap90 t10067, cap1636 t5181); Enter comes at one
            scriptArriveDelay: true,
            handler: enterAltar,
        },
        {
            type: 'object_interaction',
            objectIds: getEntityIds(altars, 'portalId'),
            walkTo: true,
            handler: exitAltar,
        },
        {
            type: 'object_interaction',
            objectIds: getEntityIds(altars, 'entranceId'),
            options: 'enter',
            walkTo: true,
            handler: enterWithTiara,
        },
    ],
};
