import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { ROCKS1 } from '@plugins/skills/mining/rocks';
import { ANVIL_WIDGET, smithables } from '@plugins/skills/smithing/forging-constants';
import { amounts, canForge, forge, openForgingInterface } from '@plugins/skills/smithing/forging.plugin';
import { type Gate, passThroughGate } from './gates';
import { goToTutorialStep, showInstruction, showTutorialStep } from './instructions';
import { Step, tutorialStep } from './progress';
import { say, wait } from './survival-tasks';

/**
 * The Mining Instructor's tasks, as Lost City 377 scripts them for the island alone (tut_mining.rs2, tut_smelting.rs2,
 * tut_smithing.rs2, and smithing.rs2 where it asks for the tutorial). To a player who is not in the tutorial the rocks,
 * furnace and anvils are like any other.
 *
 * UNVERIFIED (MF-71): what they are told out of turn, without the tool or with a full pack is on no video. It is Lost City's, from
 * before the tutorial was rewritten in October 2006. A video would settle it.
 */
interface Ore {
    name: string;
    item: string;
    /** From one step to the next, as the player prospects and mines the two in either order. */
    prospected: Record<number, number>;
    mined: Record<number, number>;
}

export const ROCKS: Record<number, Ore> = {
    3042: {
        name: 'copper',
        item: 'rs:copper_ore',
        prospected: { [Step.prospect]: Step.prospectedCopper, [Step.prospectedTin]: Step.prospectedCopperLast },
        mined: { [Step.mineRocks]: Step.minedCopper, [Step.minedTin]: Step.smelt },
    },
    3043: {
        name: 'tin',
        item: 'rs:tin_ore',
        prospected: { [Step.prospect]: Step.prospectedTin, [Step.prospectedCopper]: Step.prospectedTinLast },
        mined: { [Step.mineRocks]: Step.minedTin, [Step.minedCopper]: Step.smelt },
    },
};
export const FURNACE = 3044;
export const ORES = Object.values(ROCKS).map(ore => ore.item);
export const BAR = 'rs:bronze_bar';
const DAGGER = 'rs:bronze_dagger';

const SMELT_ANIMATION = 899;
const PROSPECT = 'rs:sound/prospect';
// UNVERIFIED (MT-64), heard in no recording and on no film: mine_quick by Lost City 377 alone.
const SWING = 'rs:sound/mine_quick';
const ORE_COMES = 'rs:sound/mine';
const FURNACE_ROARS = 'rs:sound/furnace';

const ROCK_REFILLS_TICKS = standsFor(10);

/** Moves the player on if this is what their step asked for, and shows them where they are again if not. */
const goOn = (player: Player, next: Record<number, number>): void => {
    const step = next[tutorialStep(player)!];
    if (step === undefined) {
        showTutorialStep(player);
    } else {
        goToTutorialStep(player, step);
    }
};

export const prospectRock: objectInteractionActionHandler = async ({ player, object, position }) => {
    if (tutorialStep(player) === undefined) {
        return PASS;
    }
    const ore = ROCKS[object.objectId];
    player.face(position);
    showInstruction(player, 'Please wait.', [
        '',
        `Your character is now attempting to prospect the rock. This`,
        `should only take a few seconds.`,
    ]);
    await wait(player, 3);
    player.playSound(PROSPECT);
    goOn(player, ore.prospected);
    await say(player, `This rock contains ${ore.name}.`);
};

export const mineRock: objectInteractionActionHandler = async ({ player, object, position }) => {
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    const ore = ROCKS[object.objectId];
    player.face(position);
    if (step < Step.mineRocks) {
        await say(player, `You are not ready to mine yet.\nPlease follow the tutorial and you'll be mining in no time.`);
        return;
    }
    if (!player.inventory.hasSpace()) {
        await say(player, `Your inventory is too full to hold anymore ${ore.name}.`);
        return;
    }
    const pickaxe = bestPickaxe(player);
    if (!pickaxe) {
        await say(player, `You need a pickaxe to mine this rock. You do not have a pickaxe which you have the Mining level to use.`);
        return;
    }
    showInstruction(player, 'Please wait.', [
        '',
        `Your character is now attempting to mine the rock.`,
        `This should only take a few seconds.`,
    ]);
    player.playAnimation({ id: pickaxe.animation, delay: 10 });
    await wait(player, 0);
    player.playSound(SWING, 1, 10);
    await wait(player, 0);
    player.playSound(SWING, 1, 10);
    await wait(player, 0);
    player.playSound(ORE_COMES, 1, 10);
    await wait(player, 0);
    player.stopAnimation();
    void player.instance.replaceGameObject(ROCKS1, object, ROCK_REFILLS_TICKS);
    player.giveItem(ore.item);
    player.skills.addExp('mining', 17.5);
    goOn(player, ore.mined);
    await say(player, `You manage to mine some ${ore.name}.`);
};

const NOT_YET = `This is a furnace for smelting metal.\nYou'll learn how to use it soon.`;

/** The furnace itself, clicked. */
export const useFurnace: objectInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    await say(
        player,
        step < Step.smelt
            ? NOT_YET
            : `This is a furnace for smelting metal. To use it simply click on the ore you wish to smelt then click on the furnace you would like to use.`,
    );
};

export const smeltOre: itemOnObjectActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    if (step < Step.smelt) {
        await say(player, NOT_YET);
        return;
    }
    const missing = Object.values(ROCKS).find(ore => !player.inventory.has(ore.item));
    if (missing) {
        await say(player, `You also need some ${missing.name} ore to make a bronze bar.`);
        return;
    }
    player.playAnimation(SMELT_ANIMATION);
    player.playSound(FURNACE_ROARS);
    player.sendMessage(`You smelt the copper and tin together in the furnace.`);
    await wait(player, 3);
    ORES.forEach(ore => player.removeFirstItem(ore));
    player.skills.addExp('smithing', 6.2);
    player.giveItem(BAR);
    goOn(player, { [Step.smelt]: Step.barMade });
    player.sendMessage(`You retrieve a bar of bronze.`);
};

/** A bar on an anvil: the game's own smithing screen, once he has given the player a hammer. */
export const useAnvil: itemOnObjectActionHandler = async details => {
    const { player } = details;
    const step = tutorialStep(player);
    if (step === undefined) {
        return PASS;
    }
    if (step < Step.smithDagger) {
        await say(player, `You need a hammer to work the metal with.\nTalk to the mining instructor to get one`);
        return;
    }
    openForgingInterface(details);
    if (step === Step.smithDagger && player.interfaceState.findWidget(ANVIL_WIDGET)) {
        showInstruction(player, 'Smithing a dagger.', [
            `Now you have the Smithing menu open, you will see a list of all`,
            `the things you can make. Only the dagger can be made at your`,
            `skill level; this is shown by the white text under it. You'll need`,
            `to select the dagger to continue.`,
        ]);
        await player.interfaceState.widgetClosed('screen');
        showTutorialStep(player);
    }
};

/** The smithing screen makes daggers here and nothing else. */
export const smithOnIsland: itemInteractionActionHandler = async ({ player, itemId, option }) => {
    if (tutorialStep(player) === undefined) {
        return PASS;
    }
    const chosen = smithables.get(itemId);
    const amount = amounts[option];
    if (!chosen || !amount || !player.interfaceState.findWidget(ANVIL_WIDGET)) {
        return;
    }
    player.interfaceState.closeAllSlots();
    if (chosen !== smithables.get(gameId(DAGGER))) {
        await say(player, `You cannot make this on Tutorial Island.`);
        return;
    }
    if (!canForge(player, chosen)) {
        return;
    }
    const held = player.inventory.amount(DAGGER);
    await forge(player, chosen, amount);
    if (tutorialStep(player) === Step.smithDagger && player.inventory.amount(DAGGER) > held) {
        goToTutorialStep(player, Step.miningDone);
    }
};

/** The gate out of the mine. */
export const MINE_GATE_LEFT = 3020;
export const MINE_GATE_RIGHT = 3021;
const GATE_X = 3094;
const GATE: Gate = {
    edge: 'east',
    shut: [
        { objectId: MINE_GATE_LEFT, x: GATE_X, y: 9503 },
        { objectId: MINE_GATE_RIGHT, x: GATE_X, y: 9502 },
    ],
    open: [
        { objectId: 1562, x: GATE_X + 1, y: 9503, orientation: 1 },
        { objectId: 1563, x: GATE_X + 1, y: 9502, orientation: 3 },
    ],
};

export const mineGate: objectInteractionActionHandler = async ({ player, object }) => {
    const step = tutorialStep(player);
    if (step !== undefined && step < Step.miningDone) {
        await say(player, `You need to finish with Mining and Smithing first.`);
        return;
    }
    if (step === Step.miningDone) {
        goToTutorialStep(player, Step.findCombatInstructor);
    }
    passThroughGate(player, object, GATE, player.position.y);
    await wait(player, 1);
};
