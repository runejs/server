import { PASS } from '@engine/action/hook/action-hook';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { handler as showEquipmentStats } from '@plugins/items/equipment/equipment-stats.plugin';
import { ARROWS, BOW, DAGGER, SHIELD, SWORD, vannakaCalls } from './combat-instructor';
import { type Gate, passThroughGate } from './gates';
import { RAT, goToTutorialStep } from './instructions';
import { climbDown, climbUp } from './ladders';
import { Step, tutorialStep } from './progress';
import { say, wait } from './survival-tasks';

/**
 * The Combat Instructor's tasks, as Lost City 377 scripts them for the island (equip.rs2, tut_giant_rat.rs2 and
 * tut_doors_and_gates.rs2 where they ask for the tutorial), with the worn inventory's stats as on the videos.
 *
 * UNVERIFIED (MF-71): what they are told out of turn is on no video. It is Lost City's, from before the tutorial was rewritten in
 * October 2006. A video would settle it.
 */
export const STATS_BUTTON = 24;

export const wieldOnIsland: itemInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step === undefined || step >= Step.wornOpened) {
        return PASS;
    }
    await say(player, `You'll be told how to equip items later.`);
};

const wields = (player: Player, slot: 'main_hand' | 'off_hand', item: string): boolean =>
    player.getEquippedItem(slot)?.itemId === gameId(item);

export const onWield: equipmentChangeActionHandler = ({ player }) => {
    const step = tutorialStep(player);
    if ((step === Step.wornOpened || step === Step.statsOpened) && wields(player, 'main_hand', DAGGER)) {
        goToTutorialStep(player, Step.daggerHeld);
    } else if (step === Step.changeWeapons && wields(player, 'main_hand', SWORD) && wields(player, 'off_hand', SHIELD)) {
        goToTutorialStep(player, Step.openCombat);
    }
};

export const openStats: buttonActionHandler = details => {
    showEquipmentStats(details);
    if (tutorialStep(details.player) === Step.wornOpened) {
        goToTutorialStep(details.player, Step.statsOpened);
    }
};

export const attackRat: npcInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step === Step.inRatPit) {
        goToTutorialStep(player, Step.fightRat);
    } else if (step !== undefined && step > Step.rangeRats) {
        const arrows = player.equipment.has(ARROWS);
        if (!player.equipment.has(BOW)) {
            await say(player, `You should equip a bow and some arrows before doing that.`);
            return;
        }
        if (!arrows) {
            await say(player, `You need to equip the arrows you have in your inventory.`);
            return;
        }
    }
    return PASS;
};

export const ratKilled: npcDeathActionHandler = ({ killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    const step = tutorialStep(killer);
    if (step === Step.fightRat) {
        goToTutorialStep(killer, Step.firstKill);
    } else if (step === Step.rangeRats) {
        goToTutorialStep(killer, Step.combatDone);
    }
};

/** The rats never take a player's last hitpoint. */
export const spareTheLast: combatModifierActionHandler = ({ attacker, defender, multipliers }) => {
    if (isNpc(attacker) && attacker.key === RAT && isPlayer(defender) && defender.skills.hitpoints.level <= 1) {
        multipliers.push(0);
    }
};

/** The gate of the rat pit. */
export const PIT_GATE_LEFT = 3022;
export const PIT_GATE_RIGHT = 3023;
const PIT_X = 3111;
const PIT_GATE: Gate = {
    edge: 'west',
    shut: [
        { objectId: PIT_GATE_LEFT, x: PIT_X, y: 9518 },
        { objectId: PIT_GATE_RIGHT, x: PIT_X, y: 9519 },
    ],
    open: [
        { objectId: 1562, x: PIT_X - 1, y: 9518, orientation: 3 },
        { objectId: 1563, x: PIT_X - 1, y: 9519, orientation: 1 },
    ],
};

export const pitGate: objectInteractionActionHandler = async ({ player, object }) => {
    const step = tutorialStep(player);
    if (step !== undefined && (step < Step.combatOpened || step > Step.rangeRats)) {
        await vannakaCalls(player, `Oi! Get away from there.\nOnly enter the rat cage when I say so.`);
        return;
    }
    if (step === Step.rangeRats) {
        await vannakaCalls(player, `No, don't enter the pit.\nRange the rats from outside the cage.`);
        return;
    }
    if (step === Step.combatOpened) {
        goToTutorialStep(player, Step.inRatPit);
    }
    passThroughGate(player, object, PIT_GATE, player.position.y);
    await wait(player, 1);
};

/** The ladder up to the bank, and back down. */
export const LADDER_TO_BANK = 3030;
export const LADDER_FROM_BANK = 3031;

export const leaveCaves: objectInteractionActionHandler = async ({ player }) => {
    const step = tutorialStep(player);
    if (step !== undefined && step < Step.combatDone) {
        await vannakaCalls(player, `You're not ready to continue yet.\nYou need to know about combat before you go on.`);
        return;
    }
    await climbUp(player);
    if (step === Step.combatDone) {
        goToTutorialStep(player, Step.findBank);
    }
};

export const returnToCaves: objectInteractionActionHandler = ({ player }) => climbDown(player);
