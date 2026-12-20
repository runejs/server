import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { raiseGhost } from './ghost';
import { QUEST_ID, SKULL, Stage, ownsAnywhere, stageOf } from './stages';

/**
 * The coffin in Lumbridge graveyard and the altar in the Wizards' Tower's basement, as the 435 cache has them after the
 * 2006 rework: the closed coffin (2145) opens into 15061, which shows the skull back in once the quest is done; the
 * altar (2146) holds the skull until it is taken, and its corner skeleton (15060) comes to life then. Which form each
 * shows is the quest's varps (stages.ts). Messages: the OSRS wiki's transcript; timings and sounds: 2004scape.
 */
export const CLOSED_COFFIN = 2145;
export const OPEN_COFFIN = 15061;
/** 2004scape keeps the coffin open this long before it shuts by itself. */
const COFFIN_OPEN_TICKS = 300;
const OPEN_CHEST_ANIMATION = 536;
const CLOSE_CHEST_ANIMATION = 535;
/** coffin_open and coffin_close as the 435 cache numbers them (Jagex's names; 2004scape's own numbering has 300/301). */
const COFFIN_OPEN_SOUND = 'rs:sound/coffin_open';
const COFFIN_CLOSE_SOUND = 'rs:sound/coffin_close';
/** The skeleton that rises from the altar's corner (loc 15060), and how long it stays (2004scape: 500 ticks). */
const SKELETON = 'rs:skeleton:459';
const SKELETON_AT = new Position(3120, 9569, 0);
const SKELETON_TICKS = 500;

const box = (player: Player, line: string): void => {
    dialogue([player], [text => line]);
};

export const openCoffin: objectInteractionActionHandler = ({ player, object }) => {
    player.sendMessage('You open the coffin.');
    player.playAnimation(OPEN_CHEST_ANIMATION);
    player.playSound(COFFIN_OPEN_SOUND);
    void raiseGhost(player);
    void player.instance.replaceGameObject(OPEN_COFFIN, object, COFFIN_OPEN_TICKS);
};

export const closeCoffin: objectInteractionActionHandler = ({ player, object }) => {
    player.sendMessage('You close the coffin.');
    player.playAnimation(CLOSE_CHEST_ANIMATION);
    player.playSound(COFFIN_CLOSE_SOUND);
    void raiseGhost(player);
    void player.instance.replaceGameObject(CLOSED_COFFIN, object);
};

export const searchClosedCoffin: objectInteractionActionHandler = ({ player }) => box(player, 'Maybe I should open it first.');

export const searchOpenCoffin: objectInteractionActionHandler = ({ player }) => {
    void raiseGhost(player);
    const stage = stageOf(player);
    if (stage === 'complete') {
        box(player, "There's a nice and complete skeleton in here!");
    } else if (stage >= Stage.started) {
        box(player, "There's a skeleton without a skull in here.");
    } else {
        player.sendMessage('You search the coffin and find some human remains.');
    }
};

export const skullOnClosedCoffin: itemOnObjectActionHandler = ({ player }) => box(player, 'Maybe I should open it first.');

/**
 * The skull back in the coffin ends it: the ghost says its thanks aloud and in the chatbox, and vanishes.
 */
export const skullOnOpenCoffin: itemOnObjectActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.obtainedSkull || player.removeFirstItem(SKULL) === -1) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    // The ghost is there for its release: it rises again if it had gone back
    const ghost = await raiseGhost(player);
    if (ghost) {
        ghost.say('Release! Thank you');
        await dialogue([player, { npc: ghost, key: 'ghost' }], [ghost => [Mood.happy, `Release! Thank you stranger..`]]);
        ghost.say('stranger..');
        ghost.despawn();
    }
    player.setQuestProgress(QUEST_ID, 'complete');
};

/**
 * Searching the altar for the skull: only once the ghost has said what it lost, and only one skull at a time. Taking
 * it wakes the skeleton in the corner, which fights the player.
 */
export const searchAltar: objectInteractionActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage === 'complete') {
        box(player, 'Surprisingly, this altar is empty. Probably because you took the skull off it earlier.');
        return;
    }
    if (ownsAnywhere(player, SKULL)) {
        box(player, "You already have the Ghost's skull.");
        return;
    }
    if (stage !== Stage.spokenGhost && stage !== Stage.obtainedSkull) {
        // The rework's transcript has nothing for this; 2004scape's line for the skull lying there
        box(player, "That skull looks scary. I've got no reason to take it, I think I'll leave it alone.");
        return;
    }
    player.giveItem(SKULL);
    player.setQuestProgress(QUEST_ID, Stage.obtainedSkull);
    player.sendMessage('The skeleton in the corner suddenly comes to life!');
    const skeleton = await activeWorld.spawnNpc(SKELETON, SKELETON_AT, 'SOUTH', 0, null, { respawn: false });
    turnOn(skeleton, player);
    await activeWorld.ticks(SKELETON_TICKS);
    if (skeleton.exists) {
        skeleton.despawn();
    }
};

/**
 * Dropping the skull would destroy it, so the game asks first (2004scape's opheld5, the OSRS wiki's lines). The menu's
 * own title, "Are you sure you want to drop the skull?", needs a titled options menu, which the dialogue engine does
 * not have yet; it shows the usual "Select an Option".
 */
export const dropSkull: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            text => `Dropping this skull here will destroy it!`,
            options => [`Yes.`, [execute(() => player.removeFirstItem(SKULL))], `No.`, []],
        ],
    );
};
