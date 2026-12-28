import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Filestore } from '@runejs/filestore';
import { lockedDoors } from '../../../../data/config/thieving.json';
import { doors } from './door.plugin';
import { gates } from './gate.plugin';

type Leaf = [door: number, open: number];

/**
 * Every door that is walked through, by the file that swings it, with the leaf it swings to. A file missing here fails below, and so
 * does a number its folder no longer has.
 */
const WALKED_THROUGH: Record<string, Leaf[]> = {
    'minigames/gnomeball/gnomeball.plugin.ts': [[2394, 2395]],
    'minigames/rogues-maze/maze-ways.plugin.ts': [
        [7246, 7247],
        [7222, 7223],
    ],
    'minigames/tai-bwo-cleanup/grove.plugin.ts': [
        [9038, 9040],
        [9039, 9041],
    ],
    'quests/tai-bwo-wannai-trio/village.ts': [[779, 780]],
    'minigames/warriors-guild/entrance.ts': [
        [15653, 15655],
        [15647, 15649],
        [15650, 15652],
        [15641, 15643],
        [15644, 15646],
        [15658, 15659],
        [15660, 15661],
    ],
    'npcs/al-kharid/shantay-pass.plugin.ts': [[2692, 1541]],
    'npcs/legends-guild/guards.plugin.ts': [
        [2391, 1562],
        [2392, 1563],
    ],
    'npcs/shilo-village/village.plugin.ts': [[2266, 1532]],
    'npcs/zanaris/market-doors.plugin.ts': [
        [12045, 12046],
        [12047, 12048],
    ],
    'objects/doors/brass-key-door.plugin.ts': [[1804, 1532]],
    'objects/doors/jewellers-door.plugin.ts': [[59, 1535]],
    'objects/doors/quest-doors.plugin.ts': [
        [2706, 1532],
        [1586, 1588],
        [3211, 3212],
        [3209, 3210],
    ],
    'objects/doors/whistle-door.plugin.ts': [[22, 11445]],
    'objects/dungeon-entrances/taverley-dungeon/jail-and-gate.plugin.ts': [
        [2631, 1541],
        [2623, 1541],
    ],
    'objects/guilds/guild-doors.plugin.ts': [
        [2647, 1532],
        [2712, 1532],
        [2025, 1535],
        [1805, 1535],
        [2112, 1532],
        [2514, 1532],
        [1600, 1522],
        [1601, 1523],
    ],
    'quests/biohazard/guidor.ts': [[2032, 2033]],
    'quests/biohazard/headquarters.ts': [
        [2036, 2037],
        [2034, 2035],
        [2058, 2059],
        [2060, 2061],
    ],
    'quests/plague-city/black-cross.ts': [
        [2535, 2536],
        [2526, 2527],
    ],
    'quests/plague-city/civic-office.ts': [[2528, 2529]],
    'quests/plague-city/plague-city.plugin.ts': [[2054, 2055]],
    'quests/plague-city/rehnisons.ts': [[2537, 2538]],
    'quests/black-knights-fortress/fortress-guard.ts': [
        [2337, 2340],
        [2338, 2340],
    ],
    'quests/black-knights-fortress/fortress.ts': [
        [2339, 2340],
        [2341, 17142],
    ],
    'quests/death-plateau/castle.ts': [
        [3743, 3744],
        [3747, 1535],
        [3745, 1532],
        [3746, 1532],
    ],
    'quests/dragon-slayer/crandor.ts': [
        [2606, 1588],
        [2607, 1563],
        [2608, 1562],
    ],
    'quests/dragon-slayer/dwarven-mine.ts': [[2586, 1532]],
    'quests/dragon-slayer/melzars-maze.ts': [
        [2595, 1532],
        [2596, 9464],
        [2597, 9465],
        [2598, 9466],
        [2599, 9467],
        [2600, 9468],
        [2601, 9469],
        [2602, 1532],
    ],
    'quests/druidic-ritual/prison-doors.ts': [
        [2144, 1546],
        [2143, 1541],
    ],
    'quests/clock-tower/rats.ts': [
        [37, 1541],
        [39, 1541],
    ],
    'quests/dwarf-cannon/nulodion.ts': [[3, 1532]],
    'quests/eadgars-ruse/storeroom.ts': [[3810, 3811]],
    'quests/elemental-workshop/way-in.ts': [
        [3391, 3393],
        [3390, 3392],
    ],
    'quests/observatory-quest/cavern.ts': [
        [2200, 1562],
        [2199, 1563],
    ],
    'quests/ernest-the-chicken/manor.ts': [
        [134, 11446],
        [135, 11447],
        [136, 11448],
        [131, 11445],
    ],
    'quests/family-crest/mine.ts': [2427, 2429, 2430, 2431].map((door): Leaf => [door, 1532]),
    'quests/fight-arena/arena.ts': [[82, 1532]],
    'quests/fight-arena/khazard-guards.ts': [[81, 1532]],
    'quests/haunted-mine/crystals.ts': [
        [4962, 1532],
        [4963, 1522],
        [4964, 1523],
    ],
    'quests/hazeel-cult/mansion.ts': [[2854, 2855]],
    'quests/horror-from-the-deep/strange-wall.ts': [
        [4545, 4549],
        [4546, 4548],
    ],
    'quests/lost-city/way-to-zanaris.ts': [[2406, 10363]],
    'quests/pirates-treasure/food-store.ts': [[2069, 2070]],
    'quests/priest-in-peril/drezels-cell.ts': [[3463, 3464]],
    'quests/priest-in-peril/mausoleum.ts': [
        [3444, 3446],
        [3445, 3446],
    ],
    'quests/priest-in-peril/temple-doors.ts': [
        [3489, 3491],
        [3490, 3492],
    ],
    'quests/prince-ali-rescue/jail-door.ts': [[2881, 1541]],
    'quests/scorpion-catcher/scorpions.ts': [[2117, 1631]],
    'quests/shades-of-mortton/catacombs.ts': [4106, 4107, 4108, 4109].map((door): Leaf => [door, 4110]),
    'quests/shield-of-arrav/black-arm-hideout.ts': [[2399, 1532]],
    'quests/shield-of-arrav/phoenix-hideout.ts': [
        [2397, 1532],
        [2398, 1532],
    ],
    'skills/agility/barbarian-outpost.plugin.ts': [
        [2115, 1562],
        [2116, 1563],
    ],
    'skills/agility/wilderness.plugin.ts': [
        [2309, 1541],
        [2307, 1562],
        [2308, 1563],
    ],
    'quests/temple-of-ikov/dungeon.ts': [
        [94, 1562],
        [95, 1563],
        [89, 1562],
        [90, 1563],
        [92, 1535],
        [99, 1532],
        [102, 1538],
    ],
    'quests/temple-of-ikov/warrior.ts': [[93, 1532]],
    'quests/the-fremennik-trials/stage.ts': [[4148, 4249]],
    'quests/the-fremennik-trials/peers-house.ts': [
        [4165, 4249],
        [4166, 4249],
    ],
    'quests/tree-gnome-village/stronghold.ts': [[2184, 1532]],
    'quests/the-tourist-trap/bedabin.ts': [[2700, 2701]],
    'quests/the-tourist-trap/gates.ts': [
        [2673, 1573],
        [2674, 1574],
        [2685, 1562],
        [2686, 1563],
        [2687, 1562],
        [2688, 1563],
        [2689, 1541],
    ],
    'quests/tribal-totem/mansion.ts': [[2705, 1532]],
    'quests/underground-pass/second-cave.ts': [
        [3266, 3269],
        [3268, 3269],
    ],
    'quests/underground-pass/witch.ts': [[3270, 1532]],
    'quests/waterfall/falls.ts': [[2002, 2003]],
    'quests/waterfall/golrie.ts': [[1991, 1541]],
    'random-events/evil-twin.plugin.ts': [[14982, 14983]],
    'travel/al-kharid-toll-gate.plugin.ts': [
        [2882, 1562],
        [2883, 1563],
    ],
    'quests/witchs-house/garden.ts': [[2863, 1532]],
    'quests/witchs-house/house.ts': [
        [2861, 1532],
        [2862, 1532],
        [2865, 1562],
        [2866, 1563],
    ],
    'tutorial-island/tutorial-island.plugin.ts': [3014, 3017, 3018, 3019, 3024, 3025, 3026].map((door): Leaf => [door, 1532]),
    'world/gu-tanoth/gu-tanoth.plugin.ts': [
        [2786, 1562],
        [2787, 1563],
        [2788, 1562],
        [2789, 1563],
    ],
    'world/mort-myre/mort-myre.plugin.ts': [
        [3506, 1562],
        [3507, 1563],
    ],
    'world/trollheim/trollheim.plugin.ts': [
        [3782, 3784],
        [3783, 3784],
        [3785, 3784],
        [3786, 3784],
    ],
    'world/sophanem/sophanem.plugin.ts': [[6615, 6616]],
    'world/west-ardougne/west-ardougne.plugin.ts': [
        [2039, 2040],
        [2041, 2042],
    ],
    'quests/troll-stronghold/prison.ts': [
        [3780, 3781],
        [3767, 3768],
        [3765, 3766],
    ],
};

/** Files that swing doors checked elsewhere. */
const NOT_LISTED: Record<string, string> = {
    'minigames/barrows/barrows.ts': 'its doors have no look of their own in the cache: they take one from the player',
    'objects/doors/door.plugin.ts': 'its table is checked as it is',
    'objects/doors/double-door.plugin.ts': "it swings the leaves of door.plugin's table",
    'objects/doors/slayer-tower-doors.plugin.ts': "it swings the leaves of door.plugin's table",
    'objects/doors/walk-through-door.ts': 'it is the walking through',
    'skills/thieving/locked-doors.plugin.ts': "its doors are thieving.json's, checked as they are",
};

const OWN_OPEN_FORM = "Jagex made it an open form with a model of its own, which has the door's Close";
const TURNED_WALL = "Jagex's own open form of an odd looking wall";
const NO_SUCH_COLOUR = 'the cache has no open leaf of its colour';

/** Doors whose open leaf looks otherwise, each with why. */
const OTHERWISE = new Map<string, string>([
    ['11621 11625', OWN_OPEN_FORM],
    ['11620 11624', OWN_OPEN_FORM],
    ['1508 1511', OWN_OPEN_FORM],
    ['1506 1507', OWN_OPEN_FORM],
    ['11470 11471', OWN_OPEN_FORM],
    ['11717 11718', OWN_OPEN_FORM],
    ['11719 11720', OWN_OPEN_FORM],
    ['15056 11617', 'as OSRS records it (cap1694 t4836)'],
    ['59 1535', 'as OSRS records it (cap465 t9419)'],
    // UNVERIFIED (CQ-90): the colour of these six. A film before 2007 of any of them open, near enough to tell its colour, would settle that one
    ['1805 1535', `${NO_SUCH_COLOUR}; it looks like the jeweller's (59), whose leaf is recorded`],
    ['2025 1535', `${NO_SUCH_COLOUR}; it looks like the jeweller's (59), whose leaf is recorded`],
    ['2557 1541', NO_SUCH_COLOUR],
    ['3747 1535', `${NO_SUCH_COLOUR}; it looks like the jeweller's (59), whose leaf is recorded`],
    ['2058 2059', `Jagex's own (mournerquaters_gatelopen), not mirrored as the shut one is`],
    ['3391 3393', TURNED_WALL],
    ['3390 3392', TURNED_WALL],
    ['3211 3212', TURNED_WALL],
    ['3209 3210', TURNED_WALL],
    ['2607 1563', `${NO_SUCH_COLOUR}; hung on the outer post, as on zmYEl97Smxs (21 July 2006), 1:42`],
    ['2608 1562', `${NO_SUCH_COLOUR}; hung on the outer post, as its other leaf on zmYEl97Smxs`],
    ...[4107, 4108, 4109].map((door): [string, string] => [
        `${door} 4110`,
        "the cache has one open leaf for the shades' catacombs (shadelair_doorinac), which is their bronze door's",
    ]),
    // UNVERIFIED (CQ-114): these two, which no film here shows open
    ['2865 1562', `the shock gates have no open leaf of their own; Lost City 377 has the plain gate's`],
    ['2866 1563', `the shock gates have no open leaf of their own; Lost City 377 has the plain gate's`],
    ['2700 2701', OWN_OPEN_FORM],
    ['2673 1573', 'as OSRS records it (cap3792 t14951)'],
    ['2674 1574', 'as OSRS records it (cap3792 t14951)'],
    // UNVERIFIED (MF-201 v): these four. A film of the mine under the Desert Mining Camp would settle them
    ...[2685, 2687].flatMap((left): [string, string][] => [
        [`${left} 1562`, "the mine's iron gates have no open leaf of their own: the plain gate's"],
        [`${left + 1} 1563`, "the mine's iron gates have no open leaf of their own: the plain gate's"],
    ]),
    ['3783 3784', 'the cache has one open leaf for the arena, and this door is its mirror image'],
    ['3786 3784', 'the cache has one open leaf for the arena, and this door is its mirror image'],
]);

/** The Desert Mining Camp's gate, whose leaves are recorded (OSRS 3792); Zanaris' market: fairy_mushroom_gate_door_l_open and _r_open, and Molly's door in the Evil Twin's event, which have a Close; the cache has no others. */
const ONLY_ONE_OPEN_FORM: Leaf[] = [
    [12045, 12046],
    [12047, 12048],
    [2673, 1573],
    [2674, 1574],
    [14982, 14983],
];

const PLUGINS = 'src/plugins';
const sourcesIn = (folder: string): string[] =>
    readdirSync(join(PLUGINS, folder), { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        return entry.isDirectory() ? sourcesIn(path) : path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
    });
const read = (file: string): string => readFileSync(join(PLUGINS, file), 'utf8');

describe('an open door', () => {
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;
    const look = (id: number) => {
        const { objectModels, objectModelTypes, recolorToFind, recolorToReplace, rotated } = objectStore.getObject(id)!.rendering!;
        const models = objectModels!.map((model, i) => `${objectModelTypes?.[i]}: ${model}`).sort();
        return { models, recolorToFind, recolorToReplace, mirrored: rotated };
    };
    const alike = ([door, open]: Leaf): boolean => JSON.stringify(look(open)) === JSON.stringify(look(door));

    const all: Leaf[] = [
        ...doors.map(({ closed, open }): Leaf => [closed, open]),
        ...gates.flatMap(({ main, mainOpen, secondary, secondaryOpen }): Leaf[] => [
            [main, mainOpen],
            [secondary, secondaryOpen],
        ]),
        ...lockedDoors.doors.map(({ object, leaf }): Leaf => [object, leaf]),
        ...Object.values(WALKED_THROUGH).flat(),
    ];

    it('looks like the door that was shut, but for those named', () => {
        expect(all.filter(pair => !alike(pair)).map(pair => pair.join(' '))).toEqual(
            all.map(pair => pair.join(' ')).filter(pair => OTHERWISE.has(pair)),
        );
    });

    it('cannot be clicked where it is walked through', () => {
        const leaves = [...Object.values(WALKED_THROUGH).flat(), ...lockedDoors.doors.map(({ object, leaf }): Leaf => [object, leaf])];
        expect(leaves.filter(([, open]) => objectStore.getObject(open)!.options?.some(Boolean))).toEqual(ONLY_ONE_OPEN_FORM);
    });

    it('is not excused where nothing has to be', () => {
        const pairs = new Set(all.map(pair => pair.join(' ')));
        expect([...OTHERWISE.keys()].filter(pair => !pairs.has(pair))).toEqual([]);
    });

    it('is on the list, whichever file swings it', () => {
        const swinging = sourcesIn('.').filter(file => /\b(walkThroughDoor|walkThroughDoubleDoor|swingDoor)\(/.test(read(file)));
        expect(swinging.sort()).toEqual([...Object.keys(WALKED_THROUGH), ...Object.keys(NOT_LISTED)].sort());
    });

    it.each(Object.entries(WALKED_THROUGH))('is listed as %s has it', (file, leaves) => {
        const folder = sourcesIn(dirname(file)).map(read).join('\n');
        expect(leaves.flat().filter(id => !new RegExp(`\\b${id}\\b`).test(folder))).toEqual([]);
    });
});
