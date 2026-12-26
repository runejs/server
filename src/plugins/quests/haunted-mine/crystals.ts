import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { CRYSTAL_KEY, QUEST_ID, SALVE_AMULET, SALVE_SHARD, Stage, reach, stageOf } from './stages';

/**
 * The doors of the mine's lowest level, the crystals behind the larger one, and the amulet that is made of a shard of them.
 * hauntedmine_crystals.rs2; recording 1768, t5899, 6034, 6089 and 6105.
 */
const DAYTHS_DOOR_OPEN = 1532;
export const throughDaythsDoor: objectInteractionActionHandler = ({ player, object }) =>
    walkThroughDoor(player, object, DAYTHS_DOOR_OPEN, onDoorAxis(player, object));

const LARGE_DOOR = { left: 4963, right: 4964, leftOpen: 1522, rightOpen: 1523 };
const LARGE_DOOR_SOUND = 'rs:sound/nicedoor_open';
/** At this very door in OSRS recording 1846, t5216; Lost City has `lockeddoor`, which no recording has. */
const LOCKED_SOUND = 'rs:sound/locked';
/** Where one stands to open the crystals' own; the same doors shut the mine's proper entrance off. */
const BEFORE_CRYSTALS = { x: 2772, y: 4449, w: 2, h: 2, level: 0 };

const throughLargeDoor = async (player: Player, door: LandscapeObject): Promise<void> => {
    const entering = onDoorAxis(player, door);
    if (entering && !player.inventory.has(CRYSTAL_KEY)) {
        player.sendMessage('This door appears to be locked.');
        player.playSound(LOCKED_SOUND);
        return;
    }
    if (areaContains(BEFORE_CRYSTALS, player.position) && stageOf(player) === Stage.beatDayth) {
        reach(player, Stage.foundCrystals);
    }
    await walkThroughDoubleDoor(player, door, LARGE_DOOR, entering, LARGE_DOOR_SOUND);
};
export const openLargeDoor: objectInteractionActionHandler = ({ player, object }) => throughLargeDoor(player, object);
export const keyInLargeDoor: itemOnObjectActionHandler = ({ player, object }) => throughLargeDoor(player, object);

const CHISEL = 'rs:chisel';
export const WOOL = 'rs:ball_of_wool';
/** human_pickuptable: the recording has a newer one of Old School's in its place, at the same delay. */
const CUTS = { id: 832, delay: 5 };
const CUT_SOUND = { name: 'rs:sound/mine1', delay: 5 };

/**
 * UNVERIFIED (CQ-112): where it is asked, and the words. That the quest takes it is Jagex's (article 1815, 2 November 2006) and tip.it's; Lost
 * City 289 names it in the journal and asks it nowhere. A film or recording of somebody below it at the crystals would settle it.
 */
export const CRAFTING_LEVEL = 35;

const cut = (player: Player): void => {
    if (!player.inventory.has(CHISEL)) {
        player.sendMessage("You don't have anything suitable for cutting the crystals");
        return;
    }
    if (player.skills.getLevel('crafting') < CRAFTING_LEVEL) {
        player.sendMessage(`You need a Crafting level of ${CRAFTING_LEVEL} to cut a shard from the crystal.`);
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to hold the crystal.");
        return;
    }
    player.sendMessage('You cut a shard from the crystal.');
    player.playAnimation(CUTS);
    player.playSound(CUT_SOUND.name, 1, CUT_SOUND.delay);
    giveOrDrop(player, { itemId: gameId(SALVE_SHARD), amount: 1 });
    if (stageOf(player) === Stage.foundCrystals) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

export const cutCrystal: objectInteractionActionHandler = ({ player }) => cut(player);

export const onCrystal: itemOnObjectActionHandler = ({ player, item }) => {
    if (item.itemId === gameId(CHISEL)) {
        cut(player);
    } else {
        player.sendMessage('A chisel might be more suitable for cutting these fine crystals.');
    }
};

export const stringShard = ({ player }: ItemOnItemAction): void => {
    if (player.removeFirstItem(SALVE_SHARD) === -1 || player.removeFirstItem(WOOL) === -1) {
        return;
    }
    player.giveItem(SALVE_AMULET);
    player.sendMessage('You carefully string the shard of crystal.');
};
