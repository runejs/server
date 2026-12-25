import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import {
    DRAGON_COMPLETE,
    HAMMER,
    KLARENSE,
    NAILS_PER_PLANK,
    PLANK,
    PLANKS_NEEDED,
    STEEL_NAILS,
    Stage,
    carried,
    carries,
    dragonquest,
    nearestNpc,
    setStage,
    stageOf,
    stateOf,
    updateState,
} from './stages';

/**
 * The Lady Lumbridge at Port Sarim: Lost City 377's lady_lumbridge.rs2. Her gangplank is the owner's only; her hold has
 * three forms on three levels of the map, under the deck at 47,150: with the hole in her side (level 1), patched (level
 * 2), and with Ned aboard ready to sail (level 3), and the ladder down takes the player to the one that fits. Three
 * planks, each with 30 steel nails and a hammer, patch the hole.
 */

/** Klarense sees a stranger on his gangplank from this far. */
const KLARENSE_WATCHES = 5;
/** The hold, by its form: 1_47_150_39_40 and the same tile two levels up. */
const HOLD = { x: 3047, y: 9640 };
export const HoldLevel = { holed: 1, patched: 2, readyToSail: 3 } as const;
/** Up the hold's ladder: 1_47_50_39_7, on deck. */
const DECK = new Position(3047, 3207, 1);
/** human_reachforladder: ~climb_ladder's up, which every ladder here plays. */
const CLIMB_ANIMATION = 828;

/** The hold the player climbs down into: holed until patched, Ned's once he is hired and has the map. */
export const holdLevelFor = (stage: number, planks: number, nedHired: boolean): number => {
    if (planks < PLANKS_NEEDED) {
        return HoldLevel.holed;
    }
    return (stage === Stage.nedGivenMap || stage === Stage.sailedToCrandor) && nedHired ? HoldLevel.readyToSail : HoldLevel.patched;
};

/** Whether the ship is the player's to board: bought, and the dragon not yet dead. */
export const ownsTheShip = (stage: number): boolean => stage >= Stage.boughtShip && stage < DRAGON_COMPLETE;

/** Steps across: onto the plank, then a tick later onto the deck (or the quay), as the script's two moves. */
const cross = async (player: Player, first: Position, then: Position): Promise<void> => {
    player.teleport(first);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.teleport(then);
};

/** The plank's way, by its angle: along x for west and east, y for north and south. */
const alongX = (orientation: number): boolean => orientation === 0 || orientation === 2;

export const boardShip: objectInteractionActionHandler = async ({ player, object }) => {
    if (!ownsTheShip(dragonquest(player))) {
        const klarense = nearestNpc(player.position, activeWorld.findNpcsByKey(KLARENSE, player.instance.instanceId), KLARENSE_WATCHES);
        if (klarense) {
            await dialogue(
                [player, { npc: klarense, key: 'klarense' }],
                [klarense => [Mood.neutral, `Hey, stay off my ship! That's private property!`]],
            );
        }
        return;
    }
    player.sendMessage('You board the ship.');
    const { x, y, level } = player.position;
    if (alongX(object.orientation)) {
        await cross(player, new Position(x - 1, y, level), new Position(x - 3, y, level + 1));
    } else {
        await cross(player, new Position(x, y + 1, level), new Position(x, y + 3, level + 1));
    }
};

export const leaveShip: objectInteractionActionHandler = async ({ player, object }) => {
    player.sendMessage('You disembark the ship.');
    const { x, y, level } = player.position;
    if (alongX(object.orientation)) {
        await cross(player, new Position(x + 1, y, level), new Position(x + 3, y, level - 1));
    } else {
        await cross(player, new Position(x, y - 1, level), new Position(x, y - 3, level - 1));
    }
};

const climb = async (player: Player, to: Position): Promise<void> => {
    player.playAnimation(CLIMB_ANIMATION);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.teleport(to);
};

/** Down into the hold, in the form that fits (the hook waits the arrive delay first, as the script does). */
export const climbDownIntoHold: objectInteractionActionHandler = ({ player }) => {
    const state = stateOf(player);
    const level = holdLevelFor(dragonquest(player), state.planks, state.nedHired);
    return climb(player, new Position(HOLD.x, HOLD.y, level));
};

export const climbUpToDeck: objectInteractionActionHandler = ({ player }) => climb(player, DECK);

export const repairHole: objectInteractionActionHandler = ({ player }) => {
    dialogue([player], [text => `You'll need to use wooden planks on this hole to patch it up.`]);
};

// No animation, and the hole looks the same until the third plank: a video of 14 January 2007 (kCMB4I_aJJM, 1:41).
// UNVERIFIED (CQ-51): that a plank makes no sound, and that the climbs in the ship look the same up and down, as Lost City has
// them. A film with its sound would settle it.
/** A plank on the hole: 30 steel nails and a hammer to fix it, three to close it. */
export const itemOnHole: itemOnObjectActionHandler = async ({ player, item }) => {
    const say = (line: string) => dialogue([player], [text => line]);
    if (item.itemId !== gameId(PLANK)) {
        await say(`That won't help get the ship seaworthy.`);
        return;
    }
    const stage = stageOf(player);
    if (stage !== 'complete' && stage < Stage.boughtShip) {
        await say(`You need to buy the ship first.`);
        return;
    }
    if (!carries(player, PLANK)) {
        await say(`You'll need to use wooden planks on this hole to patch it up.`);
        return;
    }
    if (carried(player, STEEL_NAILS) < NAILS_PER_PLANK) {
        await say(`You need ${NAILS_PER_PLANK} steel nails to attach the plank with.`);
        return;
    }
    if (!carries(player, HAMMER)) {
        await say(`You need a hammer to force the nails in with.`);
        return;
    }
    player.removeFirstItem(PLANK);
    takeItems(player, gameId(STEEL_NAILS), NAILS_PER_PLANK);
    const planks = Math.min(stateOf(player).planks + 1, PLANKS_NEEDED);
    updateState(player, { planks });
    if (planks < PLANKS_NEEDED) {
        await say(`You still need more planks to close the hole completely.`);
        return;
    }
    if (stage === Stage.boughtShip) {
        setStage(player, Stage.repairedShip);
    }
    // Into the patched hold, a level up
    const { x, y, level } = player.position;
    player.teleport(new Position(x, y, level + 1));
    // "holes", as the 2006 video has it
    await say(`You have successfully patched the holes in the ship.`);
};
