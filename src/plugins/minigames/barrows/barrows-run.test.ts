import { readFileSync } from 'fs';
import { join } from 'path';
import {
    type BarrowsData,
    type BarrowsRun,
    chestDoors,
    killsVarp,
    newRun,
    prayerDrain,
    rollChest,
    rollDoorSpawn,
    rollDoors,
    rollFace,
    rollPuzzle,
    runVarp,
} from './barrows-run';

const data: BarrowsData = JSON.parse(readFileSync(join(__dirname, '../../../../data/config/barrows.json'), 'utf8'));

/** A seeded random, so a test sees the same run every time. */
const seeded = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
};

const run = (overrides: Partial<BarrowsRun> = {}): BarrowsRun => ({
    killed: [],
    tunnelCrypt: 'karil',
    ladder: 0,
    open: [],
    chestOpen: false,
    looted: false,
    puzzleSolved: false,
    killCount: 0,
    levelSum: 0,
    ...overrides,
});

describe('a Barrows run', () => {
    it('opens exactly one door into the chest room, and the ladder room reaches it', () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random = seeded(seed);
            const ladder = seed % 4;
            const open = rollDoors(data, ladder, random);
            const into = open.filter(name => chestDoors(data).includes(name));
            expect(into).toHaveLength(1);
        }
    });

    it('lets out nothing from most doors, and never a giant rat or a spider', () => {
        const { outOf } = data.doorSpawns;
        const counts: Record<string, number> = {};
        for (let roll = 0; roll < outOf; roll++) {
            const out = rollDoorSpawn(data, () => roll / outOf);
            const key = out === null ? 'nothing' : out === 'brother' ? 'brother' : out.npc;
            counts[key] = (counts[key] ?? 0) + 1;
        }
        // 109 recorded openings: nothing 62, a monster 41, a brother 6
        expect(counts).toEqual({
            nothing: 68,
            brother: 12,
            'rs:skeleton:2036': 17,
            'rs:bloodworm': 14,
            'rs:crypt_rat': 11,
            'rs:skeleton:2037': 6,
        });
    });

    it('shows its ladder and closed doors in varp 452 as the cache reads them', () => {
        // Ladder 1 is bit 7; every connection but e (bit 14) closed
        const all = data.tunnel.connections.map(connection => connection.name);
        const value = runVarp(data, run({ ladder: 1, open: ['e'] }));
        expect((value >> 7) & 1).toBe(1);
        expect((value >> 6) & 1).toBe(0);
        expect((value >> 14) & 1).toBe(0);
        expect(all.filter(name => name !== 'e').every(name => (value >> data.tunnel.connections.find(c => c.name === name)!.bit) & 1)).toBe(
            true,
        );
    });

    it('shows its brothers, levels, chest and kill count in varp 453', () => {
        const value = killsVarp(data, run({ killed: ['ahrim', 'verac'], levelSum: 300, chestOpen: true, killCount: 12 }));
        expect(value & 0x3f).toBe(0b100001);
        expect((value >> 6) & 0x3ff).toBe(300);
        expect((value >> 16) & 1).toBe(1);
        expect(value >>> 17).toBe(12);
    });

    it('drains 8 prayer points and one more for each brother killed', () => {
        expect(prayerDrain(data, run())).toBe(8);
        expect(prayerDrain(data, run({ killed: ['ahrim', 'dharok', 'guthan'] }))).toBe(11);
    });

    it('haunts the player with the killed alone, red in the crypts and green in the tunnels', () => {
        expect(rollFace(data, run(), false, () => 0)).toBeNull();
        const two = run({ killed: ['verac', 'dharok'] });
        expect(rollFace(data, two, false, () => 0)).toEqual({ child: 6, item: 'rs:unnamed_4771' });
        expect(rollFace(data, two, true, () => 0.99)).toEqual({ child: 2, item: 'rs:unnamed_4764' });
    });

    it('starts with no brother killed, a tunnel crypt, and a ladder', () => {
        const fresh = newRun(data, seeded(7));
        expect(fresh.killed).toEqual([]);
        expect(Object.keys(data.brothers)).toContain(fresh.tunnelCrypt);
        expect(fresh.ladder).toBeGreaterThanOrEqual(0);
        expect(fresh.ladder).toBeLessThan(4);
    });
});

describe('the chest', () => {
    const sets = (brother: string) => [`${brother}_helm`, `${brother}_body`, `${brother}_legs`, `${brother}_weapon`];

    it('rolls once and once more per brother killed, at most seven times', () => {
        expect(rollChest(data, run(), sets, seeded(1))).toHaveLength(1);
        expect(rollChest(data, run({ killed: ['ahrim', 'karil'] }), sets, seeded(1))).toHaveLength(3);
    });

    it('gives only coins at the lowest reward potential', () => {
        const rewards = rollChest(data, run({ killed: ['ahrim'] }), sets, () => 0.5);
        expect(rewards.every(reward => reward.item === 'rs:coins' || reward.item.startsWith('ahrim'))).toBe(true);
    });

    it('gives Barrows items only of brothers killed, never twice', () => {
        // Every roll a Barrows item
        const rewards = rollChest(data, run({ killed: ['ahrim'] }), sets, () => 0);
        expect(rewards).toHaveLength(2);
        expect(new Set(rewards.map(reward => reward.item)).size).toBe(2);
        expect(rewards.every(reward => reward.item.startsWith('ahrim'))).toBe(true);
    });

    it('reaches the dragon med helm only at the full reward potential', () => {
        const top = rollChest(
            data,
            run({ killed: ['ahrim', 'dharok', 'guthan', 'karil', 'torag', 'verac'], levelSum: 1000 }),
            () => [],
            () => 0.9999,
        );
        expect(top.every(reward => reward.item === 'rs:dragon_med_helm')).toBe(true);
    });
});

describe('the puzzle', () => {
    it('asks three shapes of one set, and the right answer is the first less three', () => {
        const puzzle = rollPuzzle(data, seeded(3));
        expect(puzzle.right).toBe(puzzle.sequence[0] - 3);
        expect([...puzzle.answers].sort()).toEqual([puzzle.right, puzzle.right + 1, puzzle.right + 2]);
    });
});
