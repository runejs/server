import { PASS } from '@engine/action/hook/action-hook';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import type { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { ASHES_TICKS, canLightFireAt, stepOffTheLogs } from '@plugins/skills/firemaking/light-fire';
import type { LandscapeObject } from '@runejs/filestore';
import { type Gate, passThroughGate } from './gates';
import { goToTutorialStep, showInstruction, showTutorialStep } from './instructions';
import { Step, inTutorial, tutorialStep } from './progress';
import { AXE, NET, TINDERBOX } from './survival-expert';

/**
 * The Survival Expert's tasks, as Lost City 377 scripts them for the island alone (tut_woodcut.rs2, tut_firemaking.rs2,
 * tut_fishing.rs2, tut_cooking.rs2): fixed times, no failing but for the first shrimp, which always burns (RuneHQ's guide
 * of 2005, and OSRS's own notes of 25 Oct 2018). To a player who is not in the tutorial the island's trees, fires and
 * fish are like any other, and these pass them on.
 *
 * UNVERIFIED (MF-71): what they are told out of turn, without the tool or with a full pack is on no video. It is Lost City's, from
 * before the tutorial was rewritten in October 2006. A video would settle it.
 */
export const TREES: Record<number, number> = { 3033: 1345, 3034: 1345, 3036: 1348 };
export const OAK = 3037;
export const FIRE = 3038;
export const RANGE = 3039;
export const LOGS = 'rs:logs:2511';
export const RAW_SHRIMPS = 'rs:raw_shrimps';

const CHOP_WITH_BRONZE = 879;
const CREATE_FIRE = 733;
const SMALL_NET = 621;
const COOK_ON_FIRE = 897;
/** As at the game's other ranges (cooking.plugin.ts). */
export const COOK_ON_RANGE = 896;
// UNVERIFIED (MT-64), heard in no recording and on no film: woodchop_4 by Lost City 377 alone; every other tree has woodchop. The
// tinderbox as at any fire (light-attempt.ts)
const CHOP = 'rs:sound/woodchop_4';
const STRIKE = 'rs:sound/tinderbox_strike';
const CAST = 'rs:sound/fishing_cast';
export const FRY = 'rs:sound/fry';

const CHOP_TICKS = 10;
const TREE_REGROWS_TICKS = standsFor(16);
const ENOUGH_LOGS = 3;
const FIRE_TICKS = standsFor(150);
const LOGS_LIE_TICKS = 200;

/** A message box. */
export const say = (player: Player, message: string) => dialogue([player], [text => message]);

const him = (player: Player): string => (player.appearance.gender === 0 ? 'he' : 'she');

/** Lost City's p_delay(n): the player can do nothing else until the tick after n more. */
export const wait = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

export const chopTree: objectInteractionActionHandler = async ({ player, object }) => {
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    if (step < Step.cutTree) {
        await say(player, `You cannot cut down this tree yet.\nYou must progress further in the tutorial.`);
    } else if (!player.inventory.hasSpace()) {
        await say(player, `Your inventory is too full to hold any more logs.\nTo drop an item right-click on it and select drop.`);
    } else if (step > Step.survivalDone) {
        await say(player, `Perhaps you've done enough woodcutting now.`);
    } else if (player.inventory.amount(LOGS) >= ENOUGH_LOGS) {
        await say(player, `Perhaps you've got enough logs for now.`);
    } else if (!player.inventory.has(AXE)) {
        await say(player, `You need an axe to chop this tree.\nTalk to the survival expert to get one.`);
    } else {
        await chop(player, object);
    }
};

const chop = async (player: Player, tree: LandscapeObject): Promise<void> => {
    showInstruction(player, 'Please wait.', [
        '',
        `Your character is now attempting to cut down the tree. Sit back`,
        `for a moment while ${him(player)} does all the hard work.`,
    ]);
    player.playAnimation(CHOP_WITH_BRONZE);
    player.playSound(CHOP, 1, 18);
    for (let tick = 0; tick < CHOP_TICKS; tick++) {
        if (tick === 2) {
            player.playSound(CHOP);
        }
        if (tick === 3 || tick === 6) {
            player.playSound(CHOP, 1, 8);
        }
        if (tick === 7) {
            player.playSound(CHOP, 1, 18);
        }
        if (tick === 4 || tick === 8) {
            player.playAnimation(CHOP_WITH_BRONZE);
            player.playSound(CHOP, 1, 18);
        }
        await wait(player, 0);
    }
    player.stopAnimation();
    void player.instance.replaceGameObject(TREES[tree.objectId], tree, TREE_REGROWS_TICKS);
    player.skills.addExp('woodcutting', 25);
    player.giveItem(LOGS);
    if (tutorialStep(player) === Step.cutTree) {
        goToTutorialStep(player, Step.buildFire);
    } else {
        showTutorialStep(player);
    }
    await dialogue([player], [item => [LOGS, `You get some logs.`]]);
};

export const chopOak: objectInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    await say(
        player,
        step < Step.cutTree
            ? `You cannot cut down this tree yet.\nYou must progress further in the tutorial.`
            : `You won't be able to chop oak trees until you have a Woodcutting level of 15. You'll advance to higher Woodcutting levels by chopping down normal trees. At higher Woodcutting levels you will find even more trees you can cut.`,
    );
};

/** Whether the island's logs may be lit on a tile, telling why not (Lost City's tut_light_logs_inv and tut_light_logs_ground). */
const mayLightLogs = (player: Player, tile: Position): boolean => {
    if (!canLightFireAt(player, tile)) {
        player.sendMessage(`You can't light a fire here.`);
        return false;
    }
    if (!player.inventory.has(TINDERBOX)) {
        player.sendMessage('You need a tinderbox to light a fire.');
        return false;
    }
    return true;
};

/** Lights the logs that lie on a tile, or that `lays` puts there as the player bends down to them. */
const lightOnGround = async (player: Player, tile: Position, lays: () => WorldItem): Promise<void> => {
    await wait(player, 0);
    player.playAnimation(CREATE_FIRE);
    player.playSound(STRIKE);
    const logs = lays();
    showInstruction(player, 'Please wait.', [
        '',
        `Your character is now attempting to light the fire.`,
        `This should only take a few seconds.`,
    ]);
    await wait(player, 3);
    player.playSound(STRIKE);
    await wait(player, 2);
    if (logs.removed) {
        // They had lain there too long, or somebody took them
        player.stopAnimation();
        showTutorialStep(player);
        return;
    }
    player.instance.despawnWorldItem(logs);
    stepOffTheLogs(player);
    player.skills.addExp('firemaking', 40);
    player.playSound('rs:sound/fire_lit');
    player.face(tile, false);
    if (tutorialStep(player) === Step.buildFire) {
        goToTutorialStep(player, Step.openSkills);
    } else if (tutorialStep(player) === Step.cookShrimp) {
        goToTutorialStep(player, Step.cookOnFire);
    } else {
        showTutorialStep(player);
    }
    const fire: LandscapeObject = { objectId: FIRE, x: tile.x, y: tile.y, level: tile.level, type: 10, orientation: 1 };
    void player.instance.spawnTemporaryGameObject(fire, tile, FIRE_TICKS).then(async () => {
        // The tick after the fire is gone, as every fire's (OSRS)
        await schedule(1);
        player.instance.spawnWorldItem(gameId('rs:ashes'), tile, { expires: ASHES_TICKS });
    });
};

/** The tinderbox on logs in the pack, which are laid down where the player stands. */
export const lightLogs: itemOnItemActionHandler = async ({ player, usedItem, usedSlot, usedWithSlot }) => {
    const tile = player.position.copy();
    if (!inTutorial(player) || !mayLightLogs(player, tile)) {
        return;
    }
    player.removeItem(usedItem.itemId === gameId(LOGS) ? usedSlot : usedWithSlot);
    await lightOnGround(player, tile, () => player.instance.spawnWorldItem(gameId(LOGS), tile, { owner: player, expires: LOGS_LIE_TICKS }));
};

/** Logs somebody has dropped: "Light", or the tinderbox used on them. */
export const lightDroppedLogs = async (player: Player, logs: WorldItem): Promise<void> => {
    const tile = logs.position.copy();
    if (inTutorial(player) && mayLightLogs(player, tile)) {
        await lightOnGround(player, tile, () => logs);
    }
};

export const catchShrimp: npcInteractionActionHandler = async ({ player }) => {
    if (!inTutorial(player)) {
        return PASS;
    }
    if (!player.inventory.has(NET)) {
        await say(player, `You need to use a net to catch these fish.\nTalk to the survival expert to get one.`);
        return;
    }
    if (!player.inventory.hasSpace()) {
        await say(player, `Your inventory is too full to hold any more shrimp.\nTo drop an item right-click on it and select drop.`);
        return;
    }
    player.playAnimation(SMALL_NET);
    player.playSound(CAST, 1, 15);
    showInstruction(player, 'Please wait.', [
        `This should only take a few seconds.`,
        `As you gain Fishing experience you'll find that there are many`,
        `types of fish and many ways to catch them.`,
    ]);
    await wait(player, 2);
    player.playSound(CAST, 1, 15);
    await wait(player, 2);
    player.playSound(CAST, 1, 15);
    await wait(player, 1);
    player.stopAnimation();
    player.giveItem(RAW_SHRIMPS);
    player.skills.addExp('fishing', 10);
    if (tutorialStep(player) === Step.catchShrimp) {
        goToTutorialStep(player, Step.cookShrimp);
    } else {
        showTutorialStep(player);
    }
};

/** Whether what a player cooks on the island comes off cooked, when no lesson says so: Lost City's odds there. */
export const cooksByChance = (player: Player): boolean => randomBetween(0, 9) < 3 + player.skills.cooking.levelForExp;

/** A shrimp on one of the island's fires, or on Lev's range: the first burns, the second does not, and then it is as it falls. */
export const cookShrimp = async ({ player, object }: ItemOnObjectAction): Promise<typeof PASS | undefined> => {
    if (!inTutorial(player)) {
        return PASS;
    }
    player.playAnimation(object.objectId === RANGE ? COOK_ON_RANGE : COOK_ON_FIRE);
    player.playSound(FRY);
    await wait(player, 2);
    if (player.inventory.removeFirst(RAW_SHRIMPS) === -1) {
        return;
    }
    const step = tutorialStep(player);
    const first = step === Step.cookShrimp || step === Step.cookOnFire;
    const cooks = step === Step.burntShrimp || (!first && cooksByChance(player));
    player.giveItem(cooks ? 'rs:shrimps' : 'rs:burnt_shrimp');
    if (cooks) {
        player.skills.addExp('cooking', 30);
    }
    if (first) {
        goToTutorialStep(player, Step.burntShrimp);
    } else if (step === Step.burntShrimp) {
        goToTutorialStep(player, Step.survivalDone);
    } else {
        player.sendMessage(cooks ? `The shrimps are now nicely cooked.` : `You accidentally burn the shrimps.`);
    }
};

/** The gate on the way to the chef: both leaves swing out for three ticks and the player goes through. */
export const GATE_LEFT = 3015;
export const GATE_RIGHT = 3016;
const GATE: Gate = {
    edge: 'east',
    shut: [
        { objectId: GATE_LEFT, x: 3089, y: 3092 },
        { objectId: GATE_RIGHT, x: 3089, y: 3091 },
    ],
    open: [
        { objectId: 49, x: 3090, y: 3092, orientation: 1 },
        { objectId: 50, x: 3091, y: 3092, orientation: 1 },
    ],
};

export const survivalGate: objectInteractionActionHandler = async ({ player, object }) => {
    const step = tutorialStep(player);
    if (step !== undefined && step < Step.survivalDone) {
        await say(
            player,
            `You need to talk to the Survival Guide and complete her tasks before you are allowed to proceed through this gate.`,
        );
        return;
    }
    if (step === Step.survivalDone) {
        goToTutorialStep(player, Step.findChef);
    }
    passThroughGate(player, object, GATE, object.y);
    await wait(player, 0);
};
