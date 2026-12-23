import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { standsFor } from '@engine/world/script-length';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { freeJeremy } from './arena';
import { JEREMY, KHAZARD_ARMOUR, KHAZARD_HELMET, Stage, giveOrDrop, hasOnPerson, npcNear, setStage, stageOf } from './stages';

/**
 * The guard's chest with the Khazard armour, in the house on the town's north-east edge, and the prison's cell doors:
 * 377's quest_arena.rs2 and chests.rs2. The chest opens for everybody, a tick after the hands reach it; its boxes break
 * where 377 has them from a 2005 screenshot. The armour is found again by a player who lost a piece; 377 does not look
 * in the bank, and neither does this.
 */

/** 377's arena_guard_chest_shut and arena_guard_chest_open. */
const SHUT_CHEST = 75;
const OPEN_CHEST = 76;
const CHEST_OPEN_TICKS = standsFor(300);
/** human_openchest and human_closechest; chest_open and chest_close by their 435 ids. */
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
const CHEST_OPEN_SOUND = 52;
const CHEST_CLOSE_SOUND = 51;

export const openChest: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You open the chest.');
    player.playAnimation(OPEN_ANIMATION);
    player.playSound(CHEST_OPEN_SOUND);
    // ~open_chest: p_delay(0), and then the lid
    await player.delayManager.scriptDelay(0);
    void player.instance.replaceGameObject(OPEN_CHEST, object, CHEST_OPEN_TICKS);
};

export const closeChest: objectInteractionActionHandler = async ({ player, object }) => {
    player.playAnimation(CLOSE_ANIMATION);
    player.playSound(CHEST_CLOSE_SOUND);
    await player.delayManager.scriptDelay(0);
    player.instance.despawnGameObject(object);
    player.instance.showGameObject({ ...object, objectId: SHUT_CHEST } as LandscapeObject);
};

export const searchChest: objectInteractionActionHandler = async ({ player }) => {
    const armour = hasOnPerson(player, KHAZARD_ARMOUR);
    const helmet = hasOnPerson(player, KHAZARD_HELMET);
    if (stageOf(player) === Stage.notStarted || (armour && helmet)) {
        player.sendMessage('You search the chest, but find nothing.');
        return;
    }
    if (armour || helmet) {
        const missing = armour ? KHAZARD_HELMET : KHAZARD_ARMOUR;
        giveOrDrop(player, missing);
        await dialogue([player], [text => `You search the chest, and find the ${armour ? 'helmet' : 'armour'} of a Khazard guard.`]);
        return;
    }
    if (stageOf(player) === Stage.started) {
        setStage(player, Stage.obtainedArmour);
    }
    giveOrDrop(player, KHAZARD_ARMOUR);
    giveOrDrop(player, KHAZARD_HELMET);
    await dialogue([player], [text => `You search the chest, and find the helmet and armour of a Khazard guard.`]);
};

/** The cells' doors (377's arena_prisondoor and arena_jeremydoor), which no one but the scripts opens. */
export const openPrisonCell: objectInteractionActionHandler = ({ player }) => player.sendMessage('The gate appears to be locked.');

export const openJeremysCell: objectInteractionActionHandler = ({ player }) => player.sendMessage('The cell gate is securely locked.');

export const keysOnPrisonCell: itemOnObjectActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.shifty, `The gate is locked, but Jeremy's not in there anyway.`]]);
};

/** How near Jeremy must be for the keys to let him out (377's npc_find distance). */
const JEREMY_NEAR = 4;

export const keysOnJeremysCell: itemOnObjectActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage === Stage.givenKhaliBrew) {
        const jeremy = npcNear(player, JEREMY, JEREMY_NEAR);
        if (jeremy) {
            await freeJeremy(player, jeremy);
        }
        return;
    }
    // 377: "rs3 cage works differently so using pre-rework messages from OSRS"
    player.sendMessage(
        stage >= Stage.enteredOgreFight && stage < Stage.defeatedBouncer
            ? 'Jeremy is in the arena with his father now.'
            : "You've already rescued Jeremy from the fight arena.",
    );
};
