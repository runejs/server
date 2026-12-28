import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { SKELETON_GET_UP, SKELETON_GET_UP_CYCLES, ticksOf } from './animations';
import { raiseGhost } from './ghost';
import { ghostReleased } from './release';
import { QUEST_ID, SKULL, Stage, ownsAnywhere, stageOf } from './stages';

/**
 * The coffin in Lumbridge graveyard and the altar in the Wizards' Tower's basement, as the 435 cache has them after the
 * 2006 rework: the closed coffin (2145) opens into 15061, which shows the skull back in once the quest is done; the
 * altar (2146) holds the skull until it is taken, and its corner skeleton (15060) comes to life then. Which form each
 * shows is the quest's varps (stages.ts). Messages: the OSRS wiki's transcript; the coffin's timings and sounds:
 * 2004scape; the rework's own animations and sounds (animations.ts, RG_*): the 435 cache.
 */
export const CLOSED_COFFIN = 2145;
export const OPEN_COFFIN = 15061;
/** 2004scape keeps the coffin open this long before it shuts by itself. */
const COFFIN_OPEN_TICKS = standsFor(300);
const OPEN_CHEST_ANIMATION = 536;
const CLOSE_CHEST_ANIMATION = 535;
/** coffin_open and coffin_close as the 435 cache numbers them (Jagex's names; 2004scape's own numbering has 300/301). */
const COFFIN_OPEN_SOUND = 'rs:sound/coffin_open';
const COFFIN_CLOSE_SOUND = 'rs:sound/coffin_close';
const PLACE_SKULL_SOUND = 'rs:sound/rg_place_skull';
/** Varbit 2129 shows the open coffin with the skull back in (15053). */
const COFFIN_WITH_HEAD = 2129;
/**
 * The skeleton that rises from the altar's corner: it gets up where the 435 cache seats it (loc 15060, a 1x1 at
 * 3120,9569). It goes once its player is more than 16 tiles away.
 */
// UNVERIFIED (CQ-40): the 16, 2009scape's alone (RestlessGhostNPC). A video of someone running from it would settle it.
const SKELETON = 'rs:skeleton:459';
const SKELETON_AT = new Position(3120, 9569, 0);
const SKELETON_LEASH = 16;
const AWAKE_SOUND = 'rs:sound/rg_skeleton_awake';

const box = (player: Player, line: string): void => {
    dialogue([player], [text => line]);
};

/**
 * Opening and closing, as OSRS recorded them (recording 3171): open, the message, the next tick the animation and
 * coffin_open, the tick after the open coffin (and the ghost rising from it); close, the message, the animation and
 * coffin_close together, the closed coffin the next tick.
 */
export const openCoffin: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You open the coffin.');
    try {
        await player.delayManager.scriptDelay(0);
        player.playAnimation(OPEN_CHEST_ANIMATION);
        player.playSound(COFFIN_OPEN_SOUND);
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    void player.instance.replaceGameObject(OPEN_COFFIN, object, COFFIN_OPEN_TICKS);
    void raiseGhost(player);
};

export const closeCoffin: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You close the coffin.');
    player.playAnimation(CLOSE_CHEST_ANIMATION);
    player.playSound(COFFIN_CLOSE_SOUND);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    void player.instance.replaceGameObject(CLOSED_COFFIN, object);
    void raiseGhost(player);
};

// The line is on a film of 15 October 2005 (QX-ieoyDXh4, 16:10), after the skull is found and before it is put in. UNVERIFIED (CQ-10): that it answers the
// skull used on the coffin, as the film's text does not show the click; Lost City has it so and calls it a guess.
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

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/**
 * The skull back in the coffin ends it: the skull is placed (RG_place_skull) and seen there at once, as recorded in OSRS (by TSPS),
 * the ghost's release plays (release.ts), and the quest is complete. A player whose cutscene is cut short, by logging out, keeps
 * the quest and the skull as they were.
 */
export const skullOnOpenCoffin: itemOnObjectActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.obtainedSkull || !player.inventory.has(gameId(SKULL))) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    player.playSound(PLACE_SKULL_SOUND);
    player.sendMessage('You put the skull in the coffin.');
    setVarbit(player, COFFIN_WITH_HEAD, 1);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    const laidToRest = (): void => {
        if (player.removeFirstItem(SKULL) !== -1) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    };
    // The scroll opens a tick after the first dark picture of the churchyard, before the light is back (QcLBljlGwOo, 6:37.5)
    await playCutscene(player, ghostReleased(player.position), { onPutBack: laidToRest });
    if (stageOf(player) !== 'complete') {
        // Cut short: the skull is in their pack, and not in the coffin
        player.sendQuestVarps(QUEST_ID);
    }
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
        // UNVERIFIED (CQ-11): 2004scape's, from before the 2006 rework. 2009scape: "You search the altar and find nothing."
        box(player, "That skull looks scary. I've got no reason to take it, I think I'll leave it alone.");
        return;
    }
    giveOrDrop(player, { itemId: gameId(SKULL), amount: 1 });
    player.setQuestProgress(QUEST_ID, Stage.obtainedSkull);
    player.sendMessage('The skeleton in the corner suddenly comes to life!');
    const skeleton = await activeWorld.spawnNpc(SKELETON, SKELETON_AT, 'SOUTH', 0, null, { respawn: false });
    skeleton.playAnimation(SKELETON_GET_UP);
    player.playSound(AWAKE_SOUND);
    void watchSkeleton(skeleton, player);
    // It fights once it has got up
    await schedule(ticksOf(SKELETON_GET_UP_CYCLES));
    if (skeleton.exists && isOnline(player)) {
        turnOn(skeleton, player);
    }
};

/** The skeleton goes when its player has logged out or gone more than 16 tiles away (checked every tick). */
const watchSkeleton = async (skeleton: Npc, player: Player): Promise<void> => {
    while (skeleton.exists && !isDying(skeleton)) {
        await schedule(1);
        const strayed =
            !isOnline(player) ||
            player.position.level !== skeleton.position.level ||
            !player.position.withinInteractionDistance(skeleton.position, SKELETON_LEASH);
        if (strayed && skeleton.exists && !isDying(skeleton)) {
            skeleton.despawn();
        }
    }
};

/**
 * Dropping the skull would destroy it, so the game asks first, in a menu of its own title (2004scape's opheld5, the
 * OSRS wiki's lines).
 */
export const dropSkull: itemInteractionActionHandler = ({ player }) => {
    dialogue(
        [player],
        [
            text => `Dropping this skull here will destroy it!`,
            options =>
                titled(`Are you sure you want to drop the skull?`, [`Yes.`, [execute(() => player.removeFirstItem(SKULL))], `No.`, []]),
        ],
    );
};
