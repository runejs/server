import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { dialogueAction } from '@engine/world/actor/player/dialogue-action';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { logger } from '@runejs/common';

const planes = { min: 0, max: 3 };
const validate: (level: number) => boolean = level => {
    return planes.min <= level && level <= planes.max;
}; //TODO: prevent no-clipping.

/**
 * Climbing plays the animation for a tick, during which the player is delayed, before arriving at the other end.
 */
const CLIMB_TICKS = 1;

/** human_reachforladder up (and either way from a middle floor), human_pickupfloor down. */
const CLIMB_UP = 828;
const CLIMB_DOWN = 827;

/**
 * Ladders that land on a set tile, as 2004Scape's scripts have them, rather than straight above or below the player
 * (or, between a cellar and the surface, a fixed offset from the player): the Wizards' Tower and its cellar, whose
 * ladders are reached from more than one side. Checked against the 435 cache: each ladder stands on its tile, and
 * each landing is one a player can stand on.
 */
const LANDINGS: { id: number; at: [x: number, y: number, level: number]; to: [x: number, y: number, level: number] }[] = [
    // wizards_tower_laddertop: down into the cellar
    { id: 2147, at: [3104, 3162, 0], to: [3104, 9576, 0] },
    // wizards_tower_ladder: up into the tower
    { id: 2148, at: [3103, 9576, 0], to: [3105, 3162, 0] },
    // The goblin village watchtower (the 2006 Goblin Diplomacy rework): ground straight to the top and back, the
    // middle floor's ladder (16557) having no option; both ends land east of the ladder, open on both floors
    { id: 16450, at: [2954, 3497, 0], to: [2955, 3497, 2] },
    { id: 16556, at: [2954, 3497, 2], to: [2955, 3497, 0] },
    // The Black Knights' Fortress: down from the top floor into the knights' hall, beside the ladder rather than in
    // the room below it (2004scape's loc_1746 at 2_47_54_17_57)
    { id: 17149, at: [3025, 3513, 2], to: [3025, 3514, 1] },
    // Up from the pool of slime, beside the Ectofuntus' trapdoor (recorded: OSRS 377 t4 and t1021)
    { id: 5264, at: [3668, 9888, 3], to: [3654, 3519, 0] },
    // phasmatys_brewery_ladder: up behind the Green Ghost's bar, on the one side from which its trapdoor is opened, by the cache
    { id: 7433, at: [3682, 9962, 0], to: [3681, 3497, 0] },
    // contact_ladder and its top, in Sophanem: up on one side and out on the other, and so down (OSRS 331 t10505 and t13549)
    { id: 1747, at: [3283, 2755, 0], to: [3283, 2754, 1] },
    { id: 1746, at: [3283, 2755, 1], to: [3283, 2756, 0] },
    // jewellersladder: up over Grum's shop in Port Sarim (Lost City 377, quest_arthur.rs2; the Lady of the Lake waits there
    // in Merlin's Crystal)
    { id: 60, at: [3013, 3244, 0], to: [3013, 3245, 1] },
    // Falador's houses and towers, from the 2006 rework: up on one side of the ladder and out on the other, as OSRS records
    // the tower at 2954,3389 climbed both ways (cap4101 t8559 and t9067) and has the others (the Shortest Path data).
    // The bank's, at 2946,3363, is not among them: a wall closes its far side above, so it goes straight up and down
    { id: 11739, at: [2946, 3378, 0], to: [2946, 3377, 1] },
    { id: 11741, at: [2946, 3378, 1], to: [2946, 3379, 0] },
    { id: 11740, at: [2954, 3389, 0], to: [2954, 3388, 1] },
    { id: 11741, at: [2954, 3389, 1], to: [2954, 3390, 0] },
    { id: 11739, at: [2954, 3390, 1], to: [2953, 3390, 2] },
    { id: 11741, at: [2954, 3390, 2], to: [2955, 3390, 1] },
    { id: 11739, at: [2954, 3389, 2], to: [2954, 3390, 3] },
    { id: 11741, at: [2954, 3389, 3], to: [2954, 3388, 2] },
    { id: 11739, at: [3027, 3353, 0], to: [3027, 3352, 1] },
    { id: 11741, at: [3027, 3353, 1], to: [3027, 3354, 0] },
    { id: 11739, at: [3035, 3344, 0], to: [3035, 3345, 1] },
    { id: 11742, at: [3035, 3344, 1], to: [3035, 3345, 0] },
    { id: 11739, at: [3050, 3355, 1], to: [3050, 3354, 2] },
    { id: 11741, at: [3050, 3355, 2], to: [3050, 3356, 1] },
];

/**
 * Ladders whose climb down is the reach too, as recorded of each, and never otherwise: those of
 * Falador's rebuilding (OSRS 4101 t9067, 3241 t2486), of the mill north of Lumbridge (1718 t2175 and t2179), and the jail's trapdoor (465 t3364).
 */
const REACH_DOWN_IDS = [11728, 11741, 11742, 12965, 12966, 9560];

const landingAt = (id: number, at: Position): Position | null => {
    const landing = LANDINGS.find(
        ladder => ladder.id === id && ladder.at[0] === at.x && ladder.at[1] === at.y && ladder.at[2] === at.level,
    );
    return landing ? new Position(landing.to[0], landing.to[1], landing.to[2]) : null;
};

/**
 * Straight above or below the player; from the surface to a cellar (y 6400 and above) and back, 6414 tiles north or
 * south and a tile across.
 */
const landingFrom = (position: Position, up: boolean): Position => {
    const newPosition = new Position(position.x, position.y, position.level);
    newPosition.level = position.level + (up ? 1 : -1);
    if (position.level === 0) {
        if (newPosition.level === 1 && position.y >= 6400) {
            newPosition.level = 0;
            newPosition.y -= 6414;
            newPosition.x++;
        } else if (newPosition.level === -1) {
            newPosition.level = 0;
            newPosition.y += 6414;
            newPosition.x--;
        }
    }
    return newPosition;
};

export const action: objectInteractionActionHandler = async details => {
    const { player, option } = details;

    const ladderObjectName = details.objectConfig.name || '';
    if (!ladderObjectName) {
        logger.warn(`Ladder object ${details.object.objectId} has no name.`);
    }

    if (option === 'climb') {
        // 2004scape's [label,ladder_options]: its choice, the reach either way at once, p_delay(1), and the far end
        dialogueAction(player)
            .then(async d => d.options('Climb up or down the ladder?', ['Climb Up.', 'Climb Down.']))
            .then(async d => {
                d.close();
                if (d.action !== 1 && d.action !== 2) {
                    return;
                }
                const up = d.action === 1;
                const newPosition = landingAt(details.object.objectId, details.position) ?? landingFrom(player.position, up);
                if (!validate(newPosition.level)) return;
                player.playAnimation(CLIMB_UP);
                await player.delayManager.scriptDelay(1);
                player.teleport(newPosition);
            });
        return;
    }
    const up = option === 'climb-up';
    const newPosition = landingAt(details.object.objectId, details.position) ?? landingFrom(player.position, up);
    if (!validate(newPosition.level)) return;
    // No message: 2004scape's ~climb_ladder says nothing, nor do some 90 OSRS climbs of common ladders
    player.playAnimation(up || REACH_DOWN_IDS.includes(details.object.objectId) ? CLIMB_UP : CLIMB_DOWN);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    player.teleport(newPosition);
};

/**
 * Ladders whose script waits the arrive delay itself, as 2004Scape's do for 1746 to 1748 (p_arrivedelay): a player
 * who walked up is held a second tick beside the ladder before the climb. 12964 to 12966 came after 2004Scape's
 * maps and are taken to be the same ladders.
 */
const SCRIPT_ARRIVE_DELAYED_IDS = [
    'rs:object/1746',
    'rs:object/1747',
    'rs:object/1748',
    // loc_1749 and loc_1750, down and up: Varrock's, the Zoo's, Shilo Village's and others (recorded: cap1424 t31 to t39)
    'rs:object/1749',
    'rs:object/1750',
    // grandtree_laddermiddle: the Grand Tree's second floor, up, down or asked which
    'rs:object/2884',
    // laddertop_norim: down from the Barbarian Outpost agility course's ledge
    'rs:object/3205',
    'rs:object/12964',
    'rs:object/12965',
    'rs:object/12966',
    // The Black Knights' Fortress's ladders, which the 435 cache numbers anew (2004scape's 1746, 1747 and 1750 there).
    // The one down into the knights' meeting (17160) is the quest's, which sets the knights on the player.
    'rs:object/17148',
    'rs:object/17149',
    'rs:object/17159',
    // Falador's: the reach two ticks after the player gets there, as recorded (cap4101 t8567 to t8569)
    'rs:object/11727',
    'rs:object/11728',
    'rs:object/11739',
    'rs:object/11740',
    'rs:object/11741',
    'rs:object/11742',
    // Up to Captain Siad in the Desert Mining Camp and down again, with the same two ticks (OSRS 3792 t14976 to t14979)
    'rs:object/18903',
    'rs:object/18904',
    // prison_ladder_up and its top, recorded with the same two ticks (cap465 t2800 to t2803), and the jail roof's trapdoor
    'rs:object/9558',
    'rs:object/9559',
    'rs:object/9560',
    // wild_ladder, wild_laddertop and wild_ladder_middle: the four corners of the Dark Warriors' Fortress. UNVERIFIED (MR-37):
    // nobody has recorded one; they are taken to be the same ladders as the others. A recording would settle it.
    'rs:object/14745',
    'rs:object/14746',
    'rs:object/14747',
    // Down from the house in the east of Yanille, whose ladder up is a 1747, and between Nardah's houses and their roofs: straight
    // up and down, two ticks each (OSRS's, the Shortest Path data)
    'rs:object/18322',
    'rs:object/10493',
    'rs:object/10494',
    // Pollnivneach's, in four of its houses, the same way by the same data. UNVERIFIED (MF-192): nobody has recorded one. A recording would settle it
    'rs:object/6260',
    'rs:object/6261',
    // fairy_ladder_wind_up and fairy_ladder_wind_down, in Zanaris' mill. UNVERIFIED (CQ-89): nobody has recorded them; they are taken
    // to be the same ladders as the others. A recording would settle it.
    'rs:object/12112',
    'rs:object/12113',
    // Out of the pool of slime, two ticks as recorded (OSRS 377 t1018 to t1020)
    'rs:object/5264',
    // Out of Port Phasmatys' brewery. UNVERIFIED (MR-92): its two ticks, which are the other ladders'. A recording would settle it
    'rs:object/7433',
    // boardgames_ladderup and boardgames_ladderdown, between the floors of the Games Room's two outer rooms. UNVERIFIED (GR-9): that they go straight up and
    // down, as the others do: no script and no recording has them. A film of one climbed would settle it
    'rs:object/4647',
    'rs:object/4648',
    // ship_ladder and ship_laddertop, between a ship's hold and deck (Lost City 377, ladders.rs2), and the jeweller's
    'rs:object/272',
    'rs:object/273',
    'rs:object/60',
];

/**
 * shipladder_angled and shipladder_top_angled, a ship's sloping ladders between its deck and its raised ends: across the
 * ladder the way it faces and a floor on, without a reach (Lost City 377, ladders.rs2).
 */
const SLOPING_IDS: Record<number, 1 | -1> = { 245: 1, 246: -1 };
const ACROSS: [number, number][] = [
    [0, 2],
    [2, 0],
    [0, -2],
    [-2, 0],
];
const climbSloping: objectInteractionActionHandler = ({ player, object }) => {
    const [dx, dy] = ACROSS[object.orientation & 3];
    const { x, y, level } = player.position;
    player.teleport(new Position(x + dx, y + dy, level + SLOPING_IDS[object.objectId]));
};

/** ladder_broken, whose rungs are gone (Melzar's Maze, and one by Varrock). */
const BROKEN_ID = 'rs:object/1752';

/**
 * The Wizards' Tower ladders (2147, 2148), whose script does not: climbed the tick after the player gets there, as
 * any scenery is used, and the goblin village watchtower's (16450, 16556).
 */
const OTHER_IDS = ['rs:object/2147', 'rs:object/2148', 'rs:object/16450', 'rs:object/16556'];

const hook = (objectIds: ObjectRef[], scriptArriveDelay: boolean) => ({
    type: 'object_interaction' as const,
    objectIds,
    options: ['climb', 'climb-up', 'climb-down'],
    walkTo: true,
    scriptArriveDelay,
    handler: action,
});

export default {
    pluginId: 'rs:ladders',
    hooks: [
        hook(SCRIPT_ARRIVE_DELAYED_IDS, true),
        hook(OTHER_IDS, false),
        { ...hook(Object.keys(SLOPING_IDS).map(id => `rs:object/${id}`) as ObjectRef[], true), handler: climbSloping },
        {
            ...hook([BROKEN_ID], false),
            // OSRS's words, as Lost City 377 has them (melzars_maze.rs2)
            handler: (({ player }) => void player.sendMessage("The ladder is broken, I can't climb it.")) as objectInteractionActionHandler,
        },
        {
            // ship_laddertop_noclimb, on the decks of the Void Knights' ship: the words are on film (Fac7VhMvGIM, 4:16), by way of Lost City 377's dock_ladder.rs2
            ...hook(['rs:object/287'], false),
            handler: (({ player }) =>
                void dialogue(
                    [player],
                    [player => [Mood.neutral, `Hmmm... I don't trust that ladder. I'm not going to climb down it.`]],
                )) as objectInteractionActionHandler,
        },
        // UNVERIFIED (CW-23): the way down over Falador's west bank can be used from its west side alone, by the cache's own
        // rule, and a wall stands there: nobody up there could come down. Used from beside it instead. How a player of 2006 got
        // down is not known; a video or recording of that ladder would settle it.
        { ...hook(['rs:object/11741'], true), at: { x: 2946, y: 3363, level: 1 }, approachRange: 1 },
    ],
};
