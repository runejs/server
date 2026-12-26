import { readFileSync } from 'fs';
import { type Waiting, givenTwice } from '../dead-clicks/waiting';
import { SHUT_DOORS, type ShutDoors, WAITING_WAYS, deadWithoutReason, doorsIn, shutWithoutReason, waysWaiting } from './dead';
import { sidesOf, tookThrough } from './journey';
import type { WayOf } from './journey';
import { type Known, extended, newOnes, questsBuilt, trimmed, written } from './known';
import { type Landing, landingsGone } from './landings';
import { isDoor, isPassage, isWay } from './options';
import { type ShutIn, leadsFromEach, neverHome, reasonsGone, together, trapsWithoutReason } from './out';
import { type Standing, isResource } from './standing';
import { maySetOut, otherAnswers } from './traveller';

const at = (key: string, x: number, y: number): Standing => ({ key, name: key, at: { x, y, level: 0 } });
const LAIR = '35_73 The lair';
const KNOWN: Known = { 'quest: The Lair': { [LAIR]: ['object 10', 'rs:dragon'] }, 'map copy': { '36_73': ['rs:ghost'] } };

describe('what stands where no player can get', () => {
    it('is new when its square does not have it, though the square is known to be shut', () => {
        const unreached = [at('rs:dragon', 2250, 4700), at('rs:whelp', 2251, 4700), at('rs:dragon', 2305, 4700)];
        expect(newOnes(unreached, KNOWN)).toEqual([unreached[1], unreached[2]]);
    });

    it('is told once for each square', () => {
        expect(newOnes([at('rs:whelp', 2250, 4700), at('rs:whelp', 2251, 4701)], KNOWN)).toHaveLength(1);
    });

    it('goes from the list once players get to it, and its reason with the last of it', () => {
        expect(trimmed(KNOWN, [at('object 10', 2250, 4700)])).toEqual({ 'quest: The Lair': { [LAIR]: ['object 10'] } });
    });

    it('is put in for a reason, under the name its square has already', () => {
        const list = extended(KNOWN, [at('rs:whelp', 2251, 4700), at('rs:bat', 3222, 3218)], 'map copy');
        expect(list['map copy']).toEqual({ [LAIR]: ['rs:whelp'], '36_73': ['rs:ghost'], '50_50': ['rs:bat'] });
        expect(list['quest: The Lair']).toEqual(KNOWN['quest: The Lair']);
    });

    it('has no reason any more when its quest has been built', () => {
        expect(questsBuilt(KNOWN, ['The lair', 'Map Copy'])).toEqual(['quest: The Lair']);
        expect(questsBuilt(KNOWN, ['Another'])).toEqual([]);
    });

    it('is written one square a line, and read back as it was', () => {
        expect(JSON.parse(written(KNOWN))).toEqual(KNOWN);
        expect(written(KNOWN).split('\n')).toContain(`        "${LAIR}": ["object 10","rs:dragon"]`);
    });
});

describe('the landings', () => {
    const landing: Landing = { in: 'spells.ts', at: [[2965, 3378, 0]] };

    it('are the ones the content names, however it spells a tile', () => {
        for (const text of ['new Position(2965, 3378)', '{ x: 2965, y: 3378 }', '"x": 2965,\n        "y": 3378', '[2965, 3378, 0]']) {
            expect(landingsGone({ Falador: landing }, () => text)).toEqual([]);
        }
    });

    it('are told when they have moved', () => {
        expect(landingsGone({ Falador: landing }, () => 'new Position(2966, 3378)')).toEqual([
            'Falador: spells.ts no longer has 2965, 3378',
        ]);
    });
});

describe('the ways', () => {
    it('are known by what their options are called', () => {
        expect(['climb-up', 'enter', 'squeeze-through', 'walk-across', 'pull', 'jump-over'].every(option => isWay(option))).toBe(true);
        expect(['open', 'mine', 'search', 'close', 'talk-to'].some(option => isWay(option))).toBe(false);
        expect(['open', 'slash', 'pay-toll(10gp)'].every(isDoor)).toBe(true);
        expect(['pay-fare', 'travel', 'teleport'].every(isPassage)).toBe(true);
        expect(['trade', 'attack', 'pickpocket'].some(isPassage)).toBe(false);
    });

    it('are vines cut down, but no trees', () => {
        expect(isWay('chop-down', 'Vines')).toBe(true);
        expect(isWay('chop-down', 'Jungle Tree')).toBe(false);
    });

    it('lead through a door only when it lies between: stepping up to it is not enough', () => {
        // The large door of the Black Knights' Fortress, which closes the west edge of its tile
        const door = { object: { objectId: 73, x: 3008, y: 3516, level: 0, type: 0, orientation: 0 }, at: { x: 3008, y: 3516, level: 0 } };
        const at = (x: number, y: number, level = 0) => ({ x, y, level });
        expect(tookThrough(door, at(3007, 3515), at(3007, 3516), "You can't open this door.")).toBe(false);
        expect(tookThrough(door, at(3008, 3515), at(3008, 3516))).toBe(false);
        expect(tookThrough(door, at(3007, 3516), at(3008, 3516), 'You go through the door.')).toBe(true);
        expect(tookThrough(door, at(3007, 3516), at(2874, 9750))).toBe(true);
        expect(tookThrough(door, at(3007, 3516), at(3007, 3516, 1))).toBe(true);
    });

    it('are tried from each side of an object, but from no corner', () => {
        const around = [0, 1, 2].flatMap(x => [0, 1, 2].map(y => ({ x, y, level: 0 })));
        expect(sidesOf(around).map(side => side.map(({ x, y }) => [x, y]))).toEqual([[[1, 0]], [[1, 2]], [[0, 1]], [[2, 1]], [[1, 1]]]);
    });
});

describe('who sets out', () => {
    const LUMBRIDGE = { x: 3222, y: 3222, level: 0 };
    const [ROOM, CITY_SIDE] = [5175, 5177].map(y => ({ x: 2399, y, level: 0 }));

    it('goes with any number of others, but alone to the Fight Pit, where two are a round', () => {
        expect(maySetOut(LUMBRIDGE, [LUMBRIDGE, ROOM])).toBe(true);
        expect(maySetOut(CITY_SIDE, [LUMBRIDGE])).toBe(true);
        expect(maySetOut(CITY_SIDE, [LUMBRIDGE, ROOM])).toBe(false);
        expect(maySetOut(ROOM, [CITY_SIDE])).toBe(false);
    });
});

describe('the answers to a conversation', () => {
    /** Every way through a talk whose menus have so many rows, whatever was chosen before. */
    const through = (rows: number[]): string[] => {
        const waiting: number[][] = [[]];
        const walked: string[] = [];
        for (const answers of waiting) {
            walked.push(rows.map((_, menu) => answers[menu] ?? 0).join(''));
            waiting.push(...otherAnswers(answers, rows));
        }
        return walked;
    };

    it('are every row of every menu, each way through once', () => {
        expect(through([2, 3]).sort()).toEqual(['00', '01', '02', '10', '11', '12']);
    });

    it('are none where nothing is asked', () => {
        expect(otherAnswers([], [])).toEqual([]);
    });
});

describe('what is worth getting to', () => {
    it('is a resource, but not what grows everywhere', () => {
        expect(isResource('mine', 'Rocks')).toBe(true);
        expect(isResource('steal-from', 'Gem stall')).toBe(true);
        expect(isResource('chop down', 'Yew')).toBe(true);
        expect(isResource('chop down', 'Tree')).toBe(false);
        expect(isResource('search', 'Crate')).toBe(false);
    });
});

describe('a way that does nothing where a player stands', () => {
    const way = (objectId: number, option: string, name: string): WayOf =>
        ({ placed: { object: { objectId }, at: { x: 3434, y: 3537, level: 0 } }, option, name }) as WayOf;
    const stairs = way(4493, 'climb-up', 'Staircase');
    const gate = way(2438, 'open', 'Gate');
    const waiting: Waiting = { 'The Grand Tree, which is not built': ['2438 open'] };

    it('is told, once for its kind and with where it stands, unless it has a reason', () => {
        expect(deadWithoutReason([stairs, gate, stairs], waiting)).toEqual(['4493 climb-up (Staircase) at 3434, 3537, 0, and 1 more']);
    });

    it('loses its reason when it works', () => {
        expect(waysWaiting(waiting, [stairs, gate])).toEqual(waiting);
        expect(waysWaiting(waiting, [stairs])).toEqual({});
    });

    it('has one reason and no more', () => {
        expect(givenTwice(JSON.parse(readFileSync(WAITING_WAYS, 'utf8')))).toEqual([]);
    });

    it('may be a door that stays shut, for a reason the list has', () => {
        const known: ShutDoors = { opens: { 'a key': [2623] }, 'stays shut': { 'a cage': [2154] } };
        const [locked, cage, stranger] = [way(2623, 'open', 'Gate'), way(2154, 'open', 'Gate'), way(141, 'open', 'Door')];
        expect(shutWithoutReason([locked, cage, stranger], known)).toEqual([stranger]);
    });

    it('opens to a key or to nobody, not both', () => {
        const known: ShutDoors = JSON.parse(readFileSync(SHUT_DOORS, 'utf8'));
        const opens = doorsIn(known.opens);
        expect([...doorsIn(known['stays shut'])].filter(id => opens.has(id))).toEqual([]);
    });
});

describe('a place that nobody gets out of', () => {
    // Home, a cave that leads back, a chamber whose lift goes down only, and two rooms beyond it that lead into one another
    const WAYS = [
        [0, 1],
        [1, 0],
        [0, 2],
        [2, 3],
        [3, 2],
        [3, 4],
    ] as const;

    it('is one from which no chain of ways leads home, however many lead in', () => {
        expect(neverHome(5, [...WAYS], 0)).toEqual([2, 3, 4]);
        expect(neverHome(5, [...WAYS, [4, 1]], 0)).toEqual([]);
        expect(neverHome(5, [...WAYS, [3, 1]], 0)).toEqual([4]);
    });

    it('is left by a way from any ground that has its tile, though two lie over one another', () => {
        const [low, both, far] = [[1, 2], [2, 3], [9]].map(xs => ({ has: ({ x }: { x: number }) => xs.includes(x) }));
        expect(leadsFromEach([low, both, far], { x: 2, y: 0, level: 0 }, 2)).toEqual([
            [0, 2],
            [1, 2],
        ]);
        expect(leadsFromEach([low, both, far], { x: 2, y: 0, level: 0 }, 1)).toEqual([[0, 1]]);
    });

    it('is told together with those it leads into', () => {
        expect(together([2, 3, 4], [...WAYS])).toEqual([[2, 3, 4]]);
        expect(together([2, 4], [...WAYS])).toEqual([[2], [4]]);
    });

    it('needs a reason by one of its tiles, which goes once there is a way out', () => {
        const trap = (x: number) => ({
            at: { x, y: 10, level: 0 },
            tiles: 9,
            inBy: [],
            has: (tile: { x: number }) => Math.abs(tile.x - x) < 5,
        });
        const known: ShutIn = { 'left by its tutor': [[103, 10, 0]], 'left by a charter': [[300, 10, 0]] };
        expect(trapsWithoutReason([trap(100), trap(200)], known).map(({ at }) => at.x)).toEqual([200]);
        expect(reasonsGone([trap(100), trap(200)], known)).toEqual(['left by a charter: 300, 10, 0']);
    });
});
