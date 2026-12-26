import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { EquipmentSlot } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showLocAs } from '@plugins/quests/personal-locs';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';
import { AMULET, Stage, URN, carries, reach, stageOf } from './stages';

/** Glarial's tombstone, which lets in whoever comes in peace, and her grave below: quest_waterfall.rs2, timed as on the film (5:14 to 6:22). */
const INSCRIPTION = [
    'The grave is covered in elven script.',
    'Some of the writing is in common tongue, it reads:',
    'Here lies Glarial, wife of Baxtorian,',
    'true friend of nature in life and death.',
    'May she now rest knowing',
    'only visitors with peaceful intent can enter.',
];
/** TSPS's recording has 2555; Lost City a tile to the west of it. */
const BELOW = new Position(2555, 9844, 0);

export const readTombstone: objectInteractionActionHandler = async ({ player }) => {
    for (const [n, line] of INSCRIPTION.entries()) {
        if (n > 0 && !(await waitsThere(player, 2))) {
            return;
        }
        player.sendMessage(line);
    }
};

/** What is worn in these is a weapon or armour, whether it is worn or carried. Boots, rings and amulets are not. */
const WEAPONS_AND_ARMOUR: ReadonlySet<EquipmentSlot> = new Set([
    'head',
    'back',
    'main_hand',
    'off_hand',
    '2h',
    'torso',
    'legs',
    'hands',
    'quiver',
] as const);
const ALSO_REFUSED = [
    /_rune$/,
    /(^rs:|_)logs$/,
    /^rs:(headless_arrow|arrow_shaft|bow_string|knife)$/,
    /^rs:(clue_scroll|casket)(:\d+)?$/,
    /^rs:cannon_(base|stand|barrels|furnace)$/,
];

// UNVERIFIED (CQ-106): how far the list goes. "Any armour or weapons or runes" (tip.it, 4 July 2006); the rest is Lost City's, partly tried in Old School
export const isPeaceful = (itemId: number): boolean => {
    const item = findItem(itemId);
    const slot = item?.equipmentData?.equipmentSlot;
    return !item || !((slot && WEAPONS_AND_ARMOUR.has(slot)) || ALSO_REFUSED.some(kind => kind.test(item.key.replace(/:noted$/, ''))));
};

const comesInPeace = (player: Player): boolean =>
    [...player.inventory.items, ...player.equipment.items].every(item => !item || isPeaceful(item.itemId));

export const pebbleOnTombstone: itemOnObjectActionHandler = async ({ player }) => {
    player.sendMessage("You place the pebble in the gravestone's small indent.");
    player.sendMessage('It fits perfectly.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (!comesInPeace(player)) {
        player.sendMessage('But nothing happens.');
        return;
    }
    player.sendMessage('You hear a loud creak.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('The stone slab slides back revealing a ladder down.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.teleport(BELOW.copy());
    if (stageOf(player) === Stage.readBook) {
        reach(player, Stage.enteredTomb);
    }
    // The film's, read three times (5:40 to 6:01); Lost City has "undergound"
    player.sendMessage('You climb down to an underground passage.');
};

export const searchCoffin: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the coffin');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    if (carries(player, URN)) {
        player.sendMessage('You find nothing of interest.');
        if (await waitsThere(player, 1)) {
            player.sendMessage('You close the coffin.');
        }
        return;
    }
    player.sendMessage('Inside you find an urn full of ashes.');
    if (await waitsThere(player, 1)) {
        player.sendMessage('You take the urn and close the coffin.');
        giveOrDrop(player, { itemId: gameId(URN), amount: 1 });
    }
};

const CHEST = { shut: 1994, open: 1995, opens: 536, shuts: 535 };
const CHEST_STAYS_OPEN = standsFor(300);

/** By the hand first and the lid a tick later, like any chest's; open for whoever opens it alone. */
export const openChest: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: CHEST.opens, sound: 'rs:sound/chest_open' }, () =>
        showLocAs(player, object, CHEST.open, CHEST_STAYS_OPEN),
    );

export const shutChest: objectInteractionActionHandler = ({ player, object }) =>
    afterTheGesture(player, { animation: CHEST.shuts, sound: 'rs:sound/chest_close' }, () =>
        showLocAs(player, { ...object, objectId: CHEST.shut } as LandscapeObject, CHEST.shut),
    );

export const searchChest: objectInteractionActionHandler = ({ player }) => {
    if (carries(player, AMULET)) {
        player.sendMessage('You search the chest but find nothing.');
        return;
    }
    player.sendMessage('You search the chest and find a small amulet.');
    giveOrDrop(player, { itemId: gameId(AMULET), amount: 1 });
};
