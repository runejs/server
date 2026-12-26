import { objectNumbers } from '@engine/action/hook/hook-refs';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogueAction } from '@engine/world/actor/player/dialogue-action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { STAIRCASES, STAIRCASE_IDS, STRAIGHT_UP_OR_DOWN_IDS, type Staircase, spiralLanding } from './staircases';

/**
 * Staircases whose script waits the arrive delay itself, as 2004Scape's do for 1722 and 1723 (p_arrivedelay): a
 * player who walked up stands at the foot two ticks. Draynor Manor's 11498, 11499 and 9584 do too, two ticks after
 * the last step in an OSRS recording (its spiral up, 11511, one), and its basement stairs, 2616 and 2617, as 2004Scape's. The others (Camelot's 1725 and 1726, Lumbridge's
 * 1738 to 1740 among them) are climbed the tick after the player gets there, as any scenery is used.
 */
const SCRIPT_ARRIVE_DELAYED_IDS = [
    'rs:object/1722',
    'rs:object/1723',
    'rs:object/1733',
    'rs:object/1736',
    'rs:object/1737',
    'rs:object/1734',
    'rs:object/16173',
    'rs:object/2616',
    'rs:object/2617',
    'rs:object/9582',
    'rs:object/9584',
    'rs:object/11498',
    'rs:object/11499',
    // Burthorpe Castle's and its games room's, two ticks as recorded (cap3252 t4165 and t4998)
    'rs:object/4620',
    'rs:object/4622',
    'rs:object/4625',
    'rs:object/4626',
    // The Slayer Tower's, two ticks as recorded (cap4056 t2609, cap91 t15916, cap1858 t26539)
    'rs:object/4493',
    'rs:object/4494',
    'rs:object/4495',
    'rs:object/4496',
    // The mayor of Nardah's, two ticks as recorded (cap1788)
    'rs:object/10525',
    'rs:object/10526',
    // The Dark Wizards' Tower's and the Rogues' Castle's, two ticks as recorded (cap469, cap463)
    'rs:object/11888',
    'rs:object/11889',
    'rs:object/11890',
    'rs:object/14735',
    'rs:object/14736',
    'rs:object/14737',
    // The Ectofuntus', two ticks as recorded (OSRS 377 t1114 to t1116 and t1272 to t1274, 1846 t6115 to t6117)
    'rs:object/5262',
    'rs:object/5263',
    'rs:object/5280',
    'rs:object/5281',
    // The Mage Training Arena's, two ticks as recorded (OSRS 1757 t16786 to t16788, t16843 to t16845)
    'rs:object/10771',
    'rs:object/10773',
    'rs:object/10775',
    'rs:object/10776',
];

/** Climbed, or walked: Draynor Manor's basement stairs say Walk-Down and Walk-up. */
const OPTIONS = ['climb', 'climb-up', 'climb-down', 'walk-up', 'walk-down'];

type Way = 'up' | 'down';

export const findStaircase = (id: number, at: Position): Staircase | undefined =>
    STAIRCASES.find(stairs => stairs.id === id && stairs.at[0] === at.x && stairs.at[1] === at.y && stairs.at[2] === at.level);

export const landingFor = (stairs: Staircase, from: Position, way: Way = 'up'): Position => {
    if (way === 'down' && stairs.down) {
        return new Position(stairs.down[0], stairs.down[1], stairs.down[2]);
    }
    return stairs.to
        ? new Position(stairs.to[0], stairs.to[1], stairs.to[2])
        : new Position(from.x + stairs.by!.dx, from.y + stairs.by!.dy, from.level + stairs.by!.dlevel);
};

/**
 * The jump to the far end, at once, as 2004scape's p_telejump, without a word: 2004scape's stairs send no message, nor
 * do OSRS's ordinary ones (only Trouble Brewing's 10136 and 10137 talk, and they are not in this table). The way out of the
 * pit under Yanille's dungeon does, in Lost City 377.
 */
const climb = (player: Player, landing: Position, line?: string): void => {
    if (line !== undefined) {
        player.sendMessage(line);
    }
    player.teleport(landing);
};

export const action: objectInteractionActionHandler = async ({ player, object, objectConfig, position, option }) => {
    const stairs = findStaircase(object.objectId, position);
    const name = (objectConfig.name || 'staircase').toLowerCase();

    const spiral = spiralLanding(object, 'up') ?? spiralLanding(object, 'down');
    if (!stairs && !spiral && !STRAIGHT_UP_OR_DOWN_IDS.includes(object.objectId)) {
        logger.warn(`Staircase ${object.objectId} at ${position.x},${position.y},${position.level} has no landing.`);
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (!stairs && !spiral) {
        logger.warn(
            `Staircase ${object.objectId} at ${position.x},${position.y},${position.level} has no landing; going straight up or down.`,
        );
    }

    const landing = (way: Way): Position => {
        if (stairs) {
            return landingFor(stairs, player.position, way);
        }
        const landed = spiralLanding(object, way);
        if (landed) {
            return new Position(...landed);
        }
        const { x, y, level } = player.position;
        return new Position(x, y, level + (way === 'up' ? 1 : -1));
    };

    if (option === 'climb') {
        // A staircase that goes both ways asks which, as 2004scape's stair_options does
        dialogueAction(player)
            .then(async d => d.options('Climb up or down the stairs?', ['Climb up the stairs.', 'Climb down the stairs.']))
            .then(d => {
                d.close();
                if (d.action === 1 || d.action === 2) {
                    const chosen: Way = d.action === 1 ? 'up' : 'down';
                    climb(player, landing(chosen), stairs?.line);
                }
            });
        return;
    }

    if (stairs?.pause) {
        await player.delayManager.applyDelay(stairs.pause);
    }
    const way: Way = option === 'climb-down' || option === 'walk-down' ? 'down' : 'up';
    climb(player, landing(way), stairs?.line);
};

export default {
    pluginId: 'rs:staircases',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: SCRIPT_ARRIVE_DELAYED_IDS,
            options: OPTIONS,
            walkTo: true,
            scriptArriveDelay: true,
            handler: action,
        },
        {
            type: 'object_interaction',
            objectIds: STAIRCASE_IDS.filter(id => !objectNumbers(SCRIPT_ARRIVE_DELAYED_IDS).includes(id)),
            options: OPTIONS,
            walkTo: true,
            handler: action,
        },
    ],
};
