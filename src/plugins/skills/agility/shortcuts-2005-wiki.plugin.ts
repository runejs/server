import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { keepsFooting, onObstacle, pDelay, walkOverTo } from './obstacles';
import {
    Seq,
    balanceLog,
    directionOf,
    hasAgility,
    hopStones,
    hurt,
    jumpOver,
    scramble,
    squeezeCrevice,
    squeezePipe,
    towards,
} from './shortcut-moves';

/**
 * UNRECORDED: the agility shortcuts of 2005 and 2006 nobody was recorded using. Where the 2006 map has them, on the 435
 * cache's ids, they run from end to end as OSRS's transports have them (the Shortest Path data, by Jagex's names), at
 * the OSRS wiki's levels, XP and slip rates (Mod Ash's, research NS-49..58), each with the move of the recorded
 * shortcut most like it. A slip is shown by its hurt alone: no source gives its message or animation. Where no source
 * gives the hurt either (Taverley's floor), it is this file's stand-in, in FIDELITY-AUDIT.
 */

type Move =
    | { kind: 'scramble'; ticks: number }
    | { kind: 'crevice' }
    | { kind: 'stones' }
    | { kind: 'log' }
    | { kind: 'jump' }
    | { kind: 'pipe'; squeezes: number[] }
    | { kind: 'jutting-wall' };

interface Crossing {
    /** Where on the map, for the messages and the reader. */
    name: string;
    /** The objects that start it, by where they stand. */
    at: [number, number][];
    /** Its two ends: from either to the other, or only from the first when `oneWay`. */
    ends: [[number, number], [number, number]];
    level: number;
    /** The level the way back from the second end needs, when it differs (the Brimhaven pipe's). */
    levelBack?: number;
    xp: number;
    move: Move;
    /** The slip's rate (stat_random's low and high), its hurt (none: the slip still gets past), and its XP. */
    slip?: { low: number; high: number; hurt: [number, number] | null; xp: number };
    oneWay?: boolean;
    /** A quest the shortcut wants: done, or begun. */
    quest?: { id: string; stage: 'complete' | 'started' };
}

/** Taverley's floor hurts on a slip, by how much no source says: the Trollheim scrambles' hurt stands in. */
const STAND_IN_HURT: [number, number] = [1, 4];
const TROLLHEIM_SLIP = { low: 170, high: 253, xp: 0 };

const SHORTCUTS: Record<string, Crossing[]> = {
    // Trollheim's cliffside scrambles (troll_mountain_climbrock_2/3/4, trollheim_wildy_climb_rocks)
    'rs:object/9304': [
        {
            name: 'Trollheim medium',
            at: [
                [2878, 3666],
                [2878, 3667],
            ],
            ends: [
                [2878, 3665],
                [2878, 3668],
            ],
            level: 43,
            xp: 8,
            move: { kind: 'scramble', ticks: 4 },
            slip: { ...TROLLHEIM_SLIP, hurt: [1, 4] },
        },
    ],
    'rs:object/9305': [
        {
            name: 'Trollheim advanced',
            at: [
                [2908, 3682],
                [2909, 3683],
            ],
            ends: [
                [2907, 3682],
                [2909, 3684],
            ],
            level: 44,
            xp: 8,
            move: { kind: 'scramble', ticks: 4 },
            slip: { ...TROLLHEIM_SLIP, hurt: [1, 4] },
        },
    ],
    'rs:object/9306': [
        {
            name: 'Trollheim hard',
            at: [
                [2901, 3680],
                [2902, 3680],
            ],
            ends: [
                [2900, 3680],
                [2903, 3680],
            ],
            level: 47,
            xp: 8,
            move: { kind: 'scramble', ticks: 4 },
            slip: { ...TROLLHEIM_SLIP, hurt: [1, 3] },
        },
    ],
    // The way down off Trollheim into the Wilderness: three climbs, the last only down
    'rs:object/9327': [
        {
            name: 'Trollheim wilderness, first',
            at: [
                [2916, 3672],
                [2917, 3672],
            ],
            ends: [
                [2915, 3672],
                [2918, 3672],
            ],
            level: 64,
            xp: 0,
            move: { kind: 'scramble', ticks: 4 },
            quest: { id: 'rs:troll_stronghold', stage: 'started' },
        },
        {
            name: 'Trollheim wilderness, second',
            at: [
                [2922, 3672],
                [2923, 3673],
            ],
            ends: [
                [2921, 3672],
                [2924, 3673],
            ],
            level: 64,
            xp: 0,
            move: { kind: 'scramble', ticks: 4 },
            quest: { id: 'rs:troll_stronghold', stage: 'started' },
        },
        {
            name: 'Trollheim wilderness, last',
            at: [
                [2947, 3678],
                [2948, 3679],
                [2949, 3680],
            ],
            ends: [
                [2946, 3678],
                [2950, 3681],
            ],
            level: 64,
            xp: 0,
            move: { kind: 'scramble', ticks: 5 },
            oneWay: true,
            quest: { id: 'rs:troll_stronghold', stage: 'started' },
        },
    ],
    // Al Kharid's mining pit (alkharid_mine_sc_top/bottom)
    'rs:object/9331': [
        {
            name: 'Al Kharid mine',
            at: [[3305, 3315]],
            ends: [
                [3306, 3315],
                [3302, 3315],
            ],
            level: 38,
            xp: 0,
            move: { kind: 'scramble', ticks: 4 },
        },
    ],
    'rs:object/9332': [
        {
            name: 'Al Kharid mine',
            at: [[3303, 3315]],
            ends: [
                [3302, 3315],
                [3306, 3315],
            ],
            level: 38,
            xp: 0,
            move: { kind: 'scramble', ticks: 4 },
        },
    ],
    // The Dwarven Mine's narrow crevice (dwarf_mines_sc_wall_crack)
    'rs:object/9325': [
        {
            name: 'Dwarven Mine',
            at: [
                [3029, 9806],
                [3034, 9806],
            ],
            ends: [
                [3028, 9806],
                [3035, 9806],
            ],
            level: 42,
            xp: 0,
            move: { kind: 'crevice' },
        },
    ],
    // The stepping stones from Draynor Manor to the Champions' Guild (lumbridge_sc_stepstone): four stones then
    'rs:object/9315': [
        {
            name: "Champions' Guild",
            at: [
                [3150, 3363],
                [3151, 3363],
                [3152, 3363],
                [3153, 3363],
            ],
            ends: [
                [3149, 3363],
                [3154, 3363],
            ],
            level: 31,
            xp: 3,
            move: { kind: 'stones' },
        },
    ],
    // The log over the river north of the Sinclair Mansion (slayer_river_sc_logbalance_1/3)
    'rs:object/9322': [
        {
            name: 'Fremennik log',
            at: [[2722, 3595]],
            ends: [
                [2722, 3596],
                [2722, 3592],
            ],
            level: 48,
            xp: 4,
            move: { kind: 'log' },
        },
    ],
    'rs:object/9324': [
        {
            name: 'Fremennik log',
            at: [[2722, 3593]],
            ends: [
                [2722, 3592],
                [2722, 3596],
            ],
            level: 48,
            xp: 4,
            move: { kind: 'log' },
        },
    ],
    // Taverley Dungeon's strange floor (taverly_dungeon_floor_spikes_sc)
    'rs:object/9294': [
        {
            name: 'Taverley strange floor',
            at: [[2879, 9813]],
            ends: [
                [2877, 9813],
                [2881, 9813],
            ],
            level: 80,
            xp: 12.5,
            move: { kind: 'jump' },
            slip: { low: 0, high: 220, hurt: STAND_IN_HURT, xp: 0 },
        },
    ],
    // The jutting walls on the way south from Zanaris to the Cosmic Altar (fairy_sc_juttingwall): one medium, and the
    // two of the advanced way, which in 2006 still had two
    'rs:object/12127': [
        {
            name: 'Zanaris medium',
            at: [[2400, 4403]],
            ends: [
                [2400, 4402],
                [2400, 4404],
            ],
            level: 46,
            xp: 9.9,
            move: { kind: 'jutting-wall' },
            slip: { low: 50, high: 254, hurt: null, xp: 6 },
        },
        {
            name: 'Zanaris advanced, south',
            at: [[2408, 4395]],
            ends: [
                [2408, 4394],
                [2408, 4396],
            ],
            level: 66,
            xp: 9.9,
            move: { kind: 'jutting-wall' },
            slip: { low: 50, high: 254, hurt: null, xp: 6 },
        },
        {
            name: 'Zanaris advanced, north',
            at: [[2415, 4402]],
            ends: [
                [2415, 4401],
                [2415, 4403],
            ],
            level: 66,
            xp: 9.9,
            move: { kind: 'jutting-wall' },
            slip: { low: 50, high: 254, hurt: null, xp: 6 },
        },
    ],
    // The Arandar pass's three scrambles (elves_overpass_sc_rocks_top/bottom), Regicide done
    'rs:object/9296': [],
    'rs:object/9297': [],
    // The pipe toward Brimhaven Dungeon's moss giants (karam_dungeon_pipe2): 2009scape's 34 and 10 XP (the recorded
    // pipe at 2698,9493, 5099, is the 22 one)
    'rs:object/5100': [
        {
            name: 'Brimhaven Dungeon pipe',
            at: [
                [2655, 9567],
                [2655, 9571],
            ],
            ends: [
                [2655, 9566],
                [2655, 9573],
            ],
            level: 34,
            levelBack: 1,
            xp: 10,
            move: { kind: 'pipe', squeezes: [3, 4] },
        },
    ],
};

const ARANDAR: Crossing[] = [
    {
        name: 'Arandar easy',
        at: [
            [2346, 3299],
            [2344, 3295],
        ],
        ends: [
            [2346, 3300],
            [2344, 3294],
        ],
        level: 59,
        xp: 0,
        move: { kind: 'scramble', ticks: 6 },
    },
    {
        name: 'Arandar medium',
        at: [
            [2338, 3282],
            [2338, 3285],
        ],
        ends: [
            [2338, 3286],
            [2338, 3281],
        ],
        level: 68,
        xp: 0,
        move: { kind: 'scramble', ticks: 6 },
    },
    {
        name: 'Arandar advanced',
        at: [
            [2333, 3252],
            [2337, 3253],
        ],
        ends: [
            [2338, 3253],
            [2332, 3252],
        ],
        level: 85,
        xp: 0,
        move: { kind: 'scramble', ticks: 6 },
    },
].map(crossing => ({ ...crossing, quest: { id: 'rs:regicide', stage: 'complete' } }) as Crossing);
SHORTCUTS['rs:object/9296'] = ARANDAR;
SHORTCUTS['rs:object/9297'] = ARANDAR;

const tile = ([x, y]: [number, number]): Position => new Position(x, y, 0);

const questAllows = (player: Player, quest: Crossing['quest']): boolean =>
    !quest || questStageReached(questProgressOf(player, quest.id), quest.stage === 'complete' ? 'complete' : 1);

/** How the player gets from end to end. */
const travel = async (player: Player, crossing: Crossing, from: Position, to: Position): Promise<void> => {
    const [dx, dy] = towards(from, to);
    const tiles = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
    const move = crossing.move;
    switch (move.kind) {
        case 'scramble':
            return scramble(player, to, move.ticks);
        case 'crevice':
            return squeezeCrevice(player, dx, dy, tiles);
        case 'stones': {
            const path = Array.from({ length: tiles }, (_, step) => new Position(from.x + (step + 1) * dx, from.y + (step + 1) * dy, 0));
            return hopStones(player, path);
        }
        case 'log':
            return balanceLog(player, to.x - from.x, to.y - from.y);
        case 'jump':
            return jumpOver(player, to);
        case 'pipe':
            return squeezePipe(player, dx, dy, dy < 0 || dx < 0 ? [...move.squeezes].reverse() : move.squeezes);
        case 'jutting-wall':
            player.playAnimation(Seq.JUTTING_WALL);
            player.exactMove(to, 90, directionOf(dx, dy));
            return pDelay(2);
    }
};

const cross = ({ player, position }: ObjectInteractionAction, crossings: Crossing[]) => {
    const crossing = crossings.find(candidate => candidate.at.some(([x, y]) => x === position.x && y === position.y));
    if (!crossing) {
        return;
    }
    const [first, second] = crossing.ends.map(tile);
    // The end the player is nearer is where they set off from
    const fromFirst = player.position.distanceBetween(first) <= player.position.distanceBetween(second);
    const [from, to] = fromFirst ? [first, second] : [second, first];
    if (crossing.oneWay && !fromFirst) {
        player.sendMessage('The rocks are too steep to climb from here.');
        return;
    }
    if (!questAllows(player, crossing.quest)) {
        player.sendMessage("You can't use this shortcut yet.");
        return;
    }
    if (!hasAgility(player, !fromFirst && crossing.levelBack !== undefined ? crossing.levelBack : crossing.level)) {
        return;
    }
    return onObstacle(player, async () => {
        // Onto the end from wherever beside the rocks the walk stopped
        if (!player.position.equals(from)) {
            await walkOverTo(player, from);
        }
        await travel(player, crossing, from, to);
        if (crossing.slip && !keepsFooting(player, crossing.slip.low, crossing.slip.high)) {
            if (crossing.slip.hurt) {
                hurt(player, crossing.slip.hurt);
            }
            player.skills.addExp('agility', crossing.slip.xp);
            return;
        }
        player.skills.addExp('agility', crossing.xp);
    });
};

export default {
    pluginId: 'rs:agility_shortcuts_2005_wiki',
    hooks: Object.entries(SHORTCUTS).map(([objectId, crossings]) => ({
        type: 'object_interaction',
        objectIds: [objectId],
        walkTo: true,
        arriveDelay: false,
        handler: (action: ObjectInteractionAction) => cross(action, crossings),
    })),
};
