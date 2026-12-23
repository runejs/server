import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { type NpcDetails, type NpcServerConfig, resolveNpcExtends, translateNpcServerConfig } from '@engine/config/npc-config';
import type { ProjectileProfile } from '@engine/config/projectile-profiles';
import { Position } from '@engine/world/position';
import { FORMS } from '@plugins/world/kalphite-lair/kalphite-queen.plugin';
import { createCombatActor } from './_testing';
import { flightCycles, flightDistance, projectileOrigin } from './projectiles';

const mockDetails = new Map<string, NpcDetails>();
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findNpc: (key: string) => mockDetails.get(key) ?? null,
}));

const NPCS = join(__dirname, '../../../../data/config/npcs');
const read = (path: string) => JSON.parse(readFileSync(join(NPCS, path), 'utf8'));
const dragons = read('dragons.json');
const all: Record<string, NpcServerConfig> = Object.assign(
    {},
    ...readdirSync(join(NPCS, 'imported')).map(name => read(join('imported', name))),
);

/** The NPC's own details, as the server has them. */
const detailsOf = (key: string): NpcDetails => {
    const details = translateNpcServerConfig(key, resolveNpcExtends(all[key], dragons.presets)) as NpcDetails;
    mockDetails.set(key, details);
    return details;
};

type Tile = [x: number, y: number];
/** Where the player stood and where the shot left, from the monster's south-west tile, and the cycle it landed. */
type Shot = [player: Tile, from: Tile, lands: number];

/**
 * Shots of monsters larger than a tile, one from each side they were recorded from (OSRS, rsprox): where they leave from
 * and when they land. Jad's fire leaves three ticks after his animation, which our profile counts in.
 */
const JAD_WAITS = 90;
const RECORDED: [name: string, key: string, size: number, profile: (details: NpcDetails) => ProjectileProfile, shots: Shot[]][] = [
    [
        'Ket-Zek',
        'rs:ket_zek',
        5,
        attack(0),
        [
            [[-4, -1], [2, 2], 76],
            [[-4, 5], [2, 2], 76],
            [[4, -4], [2, 2], 76],
            [[2, 8], [2, 2], 76],
            [[8, 0], [2, 2], 76],
            [[8, 5], [2, 2], 76],
        ],
    ],
    [
        'Tok-Xil',
        'rs:tok_xil',
        3,
        attack(0),
        [
            [[-3, -4], [1, 1], 72],
            [[-3, 0], [1, 1], 64],
            [[2, 8], [1, 1], 88],
            [[6, 5], [1, 1], 72],
        ],
    ],
    [
        'TzTok-Jad',
        'rs:tztok_jad',
        5,
        attack(0),
        [
            [[-2, -3], [2, 2], 42 + JAD_WAITS],
            [[-4, 7], [2, 2], 50 + JAD_WAITS],
            [[10, 0], [2, 2], 66 + JAD_WAITS],
        ],
    ],
    [
        "the Kalphite Queen's spines",
        'rs:kalphite_queen',
        5,
        () => FORMS.get('rs:kalphite_queen')!.spineProfile,
        [
            [[3, -4], [2, 2], 58],
            [[9, 0], [2, 2], 66],
        ],
    ],
    [
        "the Kalphite Queen's lightning",
        'rs:kalphite_queen',
        5,
        () => FORMS.get('rs:kalphite_queen')!.lightningProfile,
        [
            [[-1, 0], [2, 2], 55],
            [[8, -3], [2, 2], 100],
            [[10, 2], [2, 2], 130],
        ],
    ],
    [
        "her second form's spines",
        'rs:kalphite_queen:1160',
        5,
        () => FORMS.get('rs:kalphite_queen:1160')!.spineProfile,
        [
            [[-1, 0], [2, 2], 34],
            [[8, -4], [2, 2], 58],
        ],
    ],
    [
        "her second form's lightning",
        'rs:kalphite_queen:1160',
        5,
        () => FORMS.get('rs:kalphite_queen:1160')!.lightningProfile,
        [
            [[-1, 0], [2, 2], 19],
            [[8, 0], [2, 2], 28],
        ],
    ],
    [
        'a steel dragon',
        'rs:steel_dragon',
        4,
        breath,
        [
            [[-1, -3], [1, 1], 76],
            [[-4, 3], [1, 3], 86],
            [[-3, 6], [1, 3], 76],
            [[1, -3], [1, 1], 76],
        ],
    ],
    [
        'an iron dragon',
        'rs:iron_dragon',
        4,
        breath,
        [
            [[-4, -4], [1, 1], 86],
            [[9, -1], [3, 1], 106],
            [[7, 3], [3, 3], 86],
            [[6, 7], [3, 3], 86],
        ],
    ],
    [
        'an aberrant spectre',
        'rs:aberrant_specter',
        2,
        attack(0),
        [
            [[-1, 0], [0, 0], 56],
            [[-3, 4], [0, 0], 76],
            [[1, 2], [0, 0], 56],
            [[3, -4], [0, 0], 86],
            [[4, 1], [0, 0], 76],
        ],
    ],
    [
        'the Chaos Elemental',
        'rs:chaos_elemental',
        3,
        attack(0),
        [
            [[-7, 0], [1, 1], 110],
            [[-8, 10], [1, 1], 120],
            [[4, -2], [1, 1], 60],
        ],
    ],
    [
        'a giant snail',
        'rs:giant_snail',
        3,
        attack(0),
        [
            [[1, -3], [1, 1], 40],
            [[5, -5], [1, 1], 50],
        ],
    ],
    ['a giant sea snake', 'rs:giant_sea_snake', 5, attack(0), [[[3, -4], [2, 2], 52]]],
    // These two count from their south-west tile
    [
        'Dagannoth Supreme',
        'rs:dagannoth_supreme',
        3,
        attack(0),
        [
            [[-2, -3], [1, 1], 61],
            [[-1, 5], [1, 1], 71],
            [[6, -4], [1, 1], 76],
            [[3, 6], [1, 1], 76],
        ],
    ],
    [
        'Dagannoth Prime',
        'rs:dagannoth_prime',
        3,
        attack(0),
        [
            [[-4, -2], [1, 1], 66],
            [[-1, 4], [1, 1], 66],
            [[2, 3], [1, 1], 61],
            [[3, -5], [1, 1], 71],
        ],
    ],
];

function attack(index: number) {
    return (details: NpcDetails): ProjectileProfile => details.combat!.attacks![index].projectile!.profile!;
}
function breath(details: NpcDetails): ProjectileProfile {
    return details.combat!.dragonfire!.farBreath!.profile!;
}

describe("a big monster's shot", () => {
    it.each(RECORDED)('leaves and lands as recorded: %s', (_name, key, size, profileOf, shots) => {
        const details = detailsOf(key);
        const { actor: monster } = createCombatActor('npc', key);
        Object.assign(monster, { size });
        const { actor: player } = createCombatActor('player');
        Object.assign(player, { size: 1 });
        const { x, y, level } = monster.position;
        const flown = shots.map(([[dx, dy]]): Shot => {
            player.position = new Position(x + dx, y + dy, level);
            const from = projectileOrigin(monster, player);
            return [[dx, dy], [from.x - x, from.y - y], flightCycles(profileOf(details), flightDistance(monster, player))];
        });
        expect(flown).toEqual(shots);
    });
});
