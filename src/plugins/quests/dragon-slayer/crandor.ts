import type { npcDyingActionHandler } from '@engine/action/pipe/npc-dying.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isUnsuspecting } from '@plugins/combat/core/combat-state';
import {
    DOOR_SWING_TICKS,
    INVISIBLE_WALL,
    doorOpenOffset,
    onDoorAxis,
    stepThrough,
    walkThroughDoor,
} from '@plugins/objects/doors/walk-through-door';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import type { LandscapeObject } from '@runejs/filestore';
import { DRAGON_COMPLETE, QUEST_ID, Stage, dragonquest, stateOf, updateState } from './stages';

/**
 * Crandor: Lost City 377's crandor.rs2 and elvarg.rs2. The rock opening and the climbing rope between the island and its
 * dungeon; Elvarg's gates, which open into her lair only for a player who came to kill her; the secret wall into
 * Karamja's dungeon, found from the Crandor side (or open to anyone who has slain her); and her death, which ends the
 * quest for whoever hurt her most and struck last. Her fire is the combat plugin's (combat/core/dragonfire.ts, her `elvarg` rules).
 */

/** Down the rock opening (0_44_150_17_58) and up the rope (0_44_50_17_57). */
const UNDER_THE_OPENING = new Position(2833, 9658, 0);
/** Both times it is recorded (OSRS 1106 t2678). */
const BY_THE_OPENING = new Position(2834, 3258, 0);
/** inactivesecretdoor2, the secret wall swung open. */
const OPEN_WALL = 1588;
/** The gates swung open: the right gate's leaf (loc_1563) and the left's (loc_1562). */
const RIGHT_GATE_OPEN = 1563;
const LEFT_GATE_OPEN = 1562;
// UNVERIFIED (MT-71): Lost City's, and in no recording or film with sound; OSRS records iron_door_open at many gates where Lost City has this. A
// recording cannot settle it, as the lair was rebuilt in 2007 without its gates: a film of 2006 with sound would
const GATE_SOUND = 'rs:sound/grate_open';
/** p_delay(1) on the gate's tile before going through. */
const ONTO_GATE_TICKS = 1;
/** Elvarg's lair (0_44_150_31_28 to 0_44_150_47_46), and where her death puts the player (0_44_150_30_36). */
const LAIR = { x1: 2847, y1: 9628, x2: 2863, y2: 9646 };
const OUTSIDE_THE_LAIR = new Position(2846, 9636, 0);

export const climbDownRockOpening: objectInteractionActionHandler = ({ player }) => {
    player.teleport(UNDER_THE_OPENING);
};

export const climbRope: objectInteractionActionHandler = ({ player }) => {
    player.teleport(BY_THE_OPENING);
};

/** The secret wall's sound, as recorded (OSRS 1858 t20852). */
const WALL_SCRAPES = 'rs:sound/scrape';

/** The secret wall: found from the Crandor side and remembered; opens from Karamja's only once known, or the quest done. */
export const openSecretWall: objectInteractionActionHandler = async ({ player, object }) => {
    const fromCrandor = onDoorAxis(player, object);
    if (!stateOf(player).knowsTheWall) {
        if (!fromCrandor && dragonquest(player) < DRAGON_COMPLETE) {
            player.sendMessage('Nothing interesting happens.');
            return;
        }
        player.sendMessage('You found a secret door!');
        player.sendMessage('You remember where the secret door is for future reference.');
        updateState(player, { knowsTheWall: true });
    }
    await walkThroughDoor(player, object, OPEN_WALL, fromCrandor, { sound: WALL_SCRAPES });
};

/** Lost City 377's ~door_open_mirrored: where the right gate's leaf swings to, by its angle. */
const MIRRORED_OPEN_OFFSETS: [number, number][] = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
];

/** A metal gate swung for two ticks, an invisible wall in its place and its leaf beside, as a door is. */
const swingGate = async (player: Player, gate: LandscapeObject, leafId: number, mirrored: boolean): Promise<void> => {
    const [dx, dy] = mirrored ? MIRRORED_OPEN_OFFSETS[gate.orientation & 3] : doorOpenOffset(gate);
    const instance = player.instance;
    const wall = { ...gate, objectId: INVISIBLE_WALL };
    const leaf = { ...gate, objectId: leafId, x: gate.x + dx, y: gate.y + dy, orientation: (gate.orientation + 1) & 3 };
    instance.hideGameObject(gate);
    instance.spawnGameObject(wall);
    instance.spawnGameObject(leaf);
    await schedule(DOOR_SWING_TICKS);
    instance.despawnGameObject(leaf);
    instance.despawnGameObject(wall);
    instance.showGameObject(gate);
};

/** Through one of Elvarg's gates: ~open_and_close_metal_gate. */
const throughGate = async (player: Player, gate: LandscapeObject, leafId: number, mirrored: boolean): Promise<void> => {
    // On the gate's axis is the lair's side: from there it always opens; into the lair only for her slayer-to-be
    const fromLair = onDoorAxis(player, gate);
    if (!fromLair && dragonquest(player) !== Stage.sailedToCrandor) {
        player.sendMessage('This gate is locked.');
        return;
    }
    const gateTile = new Position(gate.x, gate.y, gate.level);
    let destination = gateTile;
    // Heard as the player is put on its tile, and stepped through at a walk, as every door is (walk-through-door.ts)
    player.playSound(GATE_SOUND);
    if (fromLair) {
        if (!player.position.equals(gateTile)) {
            stepThrough(player, gateTile);
            try {
                await player.delayManager.scriptDelay(ONTO_GATE_TICKS);
            } catch {
                return;
            }
        }
        const [dx, dy] = doorOpenOffset(gate);
        destination = new Position(gate.x + dx, gate.y + dy, gate.level);
    }
    stepThrough(player, destination);
    void swingGate(player, gate, leafId, mirrored);
};

export const openRightGate: objectInteractionActionHandler = ({ player, object }) => throughGate(player, object, RIGHT_GATE_OPEN, true);

export const openLeftGate: objectInteractionActionHandler = ({ player, object }) => throughGate(player, object, LEFT_GATE_OPEN, false);

const inLair = (position: Position): boolean =>
    position.level === 0 && position.x >= LAIR.x1 && position.x <= LAIR.x2 && position.y >= LAIR.y1 && position.y <= LAIR.y2;

/**
 * From the last blow to the scroll: 1.9, 2.0 and 2.0 seconds on films of 21 July, 16 September and 5 December 2006 (zmYEl97Smxs, 3:42.9
 * to 3:44.8; FZZRg4PFBj8, 0:42.9 to 0:44.9; VPxaojkZOF4, 5:29.2 to 5:31.2), read to a tenth or a fifth of a second.
 */
const SCROLL_AFTER_TICKS = 3;

/**
 * As she falls the player stands outside the gate with the scroll before them, in the same moment on those films. Lost
 * City's dragon_complete: out of her lair, the ship's hire and repairs forgotten, and the quest done (its rewards are the
 * quest's own, given as it completes).
 */
export const slayElvarg = (player: Player): void => {
    if (inLair(player.position)) {
        player.teleport(OUTSIDE_THE_LAIR);
    }
    updateState(player, { nedHired: false, planks: 0 });
    player.setQuestProgress(QUEST_ID, 'complete');
};

/**
 * Her death ends the quest, if it was not done already, for the player who hurt her most (`killer`) and struck last. The last
 * blow alone is not enough: on a video of 9 April 2007 (6ZU7EIZcU4o, 2:22 to 2:41) a player finishes her for another she has
 * killed, and there is no scroll; it comes when they kill her again by themselves (4:04). Whose hit landed last is combat's to say:
 * a swing that misses her, or an arrow still in the air, is no last blow.
 */
// UNVERIFIED (CQ-54): that the most damage is not enough either without the last blow, as Lost City 377 has it (elvarg.rs2). In the
// video that player is dead. A film of two players at her, the one who hurt her most alive as the other finishes her, would settle it.
export const elvargDying: npcDyingActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || isUnsuspecting(npc, killer) || dragonquest(killer) >= DRAGON_COMPLETE) {
        return;
    }
    const slain = evenIfTheyLeave(killer, () => slayElvarg(killer));
    // In the slayer's own turn, after the skeletons outside have had theirs: they strike a tick later at the soonest, and the scroll is
    // seen before their blow shuts it. On the films named above it stands for 1.1, 1 and some 2 ticks, and goes with a skeleton's 0
    killer.tickQueue.requestTicks({ ticks: SCROLL_AFTER_TICKS }).then(slain, () => undefined);
};
