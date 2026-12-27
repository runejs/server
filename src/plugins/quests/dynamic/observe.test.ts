import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { type Observation, ObservationLog, areaAt, chunkTarget } from './observe';
import type { World } from './schema';

const world: World = {
    areas: [{ id: 'camelot', description: 'Camelot', from: { x: 2744, y: 3480 }, to: { x: 2775, y: 3519 } }],
};

const pelleas: Observation = {
    kind: 'npc',
    target: 'rs:sir_pelleas',
    name: 'Sir Pelleas',
    option: 'talk-to',
    at: { x: 2760, y: 3505, level: 0 },
};

const bookcase: Observation = {
    kind: 'object',
    target: '380',
    name: 'Bookcase',
    option: 'search',
    at: { x: 2757, y: 3513, level: 1 },
};

const logIn = () => {
    const directory = mkdtempSync(join(tmpdir(), 'dq-observe-'));
    let clock = 1000;
    const file = (quest: string) => join(directory, quest, 'observations.json');
    return { file, log: new ObservationLog(file, () => clock++) };
};

describe('quest areas', () => {
    test('a tile is inside an area, just outside it, or nowhere the quest listens', () => {
        expect(areaAt(world, { x: 2744, y: 3519, level: 2 })).toEqual({ area: world.areas[0], inside: true });
        expect(areaAt(world, { x: 2740, y: 3500, level: 0 })).toEqual({ area: world.areas[0], inside: false });
        expect(areaAt(world, { x: 2725, y: 3492, level: 0 })).toBeNull();
    });

    test('an area with levels listens on those floors only', () => {
        const upstairs: World = { areas: [{ ...world.areas[0], levels: [1] }] };
        expect(areaAt(upstairs, { x: 2760, y: 3505, level: 1 })?.inside).toBe(true);
        expect(areaAt(upstairs, { x: 2760, y: 3505, level: 0 })).toBeNull();
    });
});

describe('the observation log', () => {
    test('records only where the quest listens', () => {
        const { log } = logIn();
        expect(log.record('dq:grail', world, 'ann', 'ann-1', 2, { ...pelleas, at: { x: 3200, y: 3200, level: 0 } })).toBeNull();
        expect(log.entries('dq:grail')).toEqual([]);
    });

    test('every interaction with an NPC outside the cast is a signal, again after the keeper has looked', () => {
        const { log } = logIn();
        log.record('dq:grail', world, 'ann', 'ann-1', 2, pelleas);
        const [first] = log.signals('dq:grail', world);
        expect(first.entry).toMatchObject({ area: 'camelot', inside: true, kind: 'npc', target: 'rs:sir_pelleas', count: 1 });

        log.settle('dq:grail', first.entry.key, 'ignored', 'a knight outside the cast; nothing to add');
        expect(log.signals('dq:grail', world)).toEqual([]);
        log.record('dq:grail', world, 'ann', 'ann-1', 2, pelleas);
        expect(log.signals('dq:grail', world)[0].entry).toMatchObject({ count: 2, settled: { verdict: 'ignored', count: 1 } });
    });

    test('every interaction with an object is a signal, until the keeper marks it uninteresting', () => {
        const { log } = logIn();
        log.record('dq:grail', world, 'ann', 'ann-1', 2, bookcase);
        const [first] = log.signals('dq:grail', world);
        expect(first.entry).toMatchObject({ kind: 'object', target: '380', count: 1 });

        log.settle('dq:grail', first.entry.key, 'ignored', 'not yet');
        expect(log.signals('dq:grail', world)).toEqual([]);
        log.record('dq:grail', world, 'ann', 'ann-1', 2, bookcase);
        expect(log.signals('dq:grail', world)).toHaveLength(1);

        log.settle('dq:grail', first.entry.key, 'uninteresting', 'an ordinary bookcase');
        log.record('dq:grail', world, 'bob', 'bob-1', 2, bookcase);
        log.record('dq:grail', world, 'bob', 'bob-1', 2, { ...bookcase, kind: 'use', item: 'rs:candle', option: undefined });
        expect(log.signals('dq:grail', world)).toEqual([]);
    });

    test('an NPC cannot be marked uninteresting: it always wakes the keeper', () => {
        const { log } = logIn();
        log.record('dq:grail', world, 'ann', 'ann-1', 2, pelleas);
        const [{ entry }] = log.signals('dq:grail', world);
        expect(() => log.settle('dq:grail', entry.key, 'uninteresting', 'a bystander')).toThrow('NPCs always signal');
    });

    test('an uninteresting mark survives a restart', () => {
        const { log, file } = logIn();
        log.record('dq:grail', world, 'ann', 'ann-1', 2, bookcase);
        log.settle('dq:grail', log.signals('dq:grail', world)[0].entry.key, 'uninteresting', 'an ordinary bookcase');
        const reread = new ObservationLog(file);
        reread.record('dq:grail', world, 'bob', 'bob-1', 2, bookcase);
        expect(reread.signals('dq:grail', world)).toEqual([]);
    });

    test('standing just outside an area signals once enough separate sessions do it', () => {
        const { log } = logIn();
        const patient: World = { ...world, signalAfter: 3 };
        const outside = { x: 2737, y: 3500, level: 0 };
        const stand = { kind: 'visit' as const, target: chunkTarget(outside), name: 'there', at: outside };
        log.record('dq:grail', patient, 'ann', 'ann-1', 1, stand);
        log.record('dq:grail', patient, 'ann', 'ann-1', 1, stand);
        log.record('dq:grail', patient, 'bob', 'bob-1', 1, stand);
        expect(log.signals('dq:grail', patient)).toEqual([]);
        log.record('dq:grail', patient, 'cat', 'cat-1', 1, stand);
        expect(log.signals('dq:grail', patient)).toHaveLength(1);
    });

    test('doors and standing inside never signal; standing just outside does, so the area can grow', () => {
        const { log } = logIn();
        const door: Observation = { kind: 'pass', target: '1530', name: 'Door', option: 'open', at: { x: 2758, y: 3482, level: 0 } };
        const inside = { x: 2760, y: 3500, level: 0 };
        const outside = { x: 2737, y: 3500, level: 0 };
        for (const session of ['ann-1', 'bob-1']) {
            log.record('dq:grail', world, session.split('-')[0], session, 1, door);
            log.record('dq:grail', world, session.split('-')[0], session, 1, {
                kind: 'visit',
                target: chunkTarget(inside),
                name: 'here',
                at: inside,
            });
            log.record('dq:grail', world, session.split('-')[0], session, 1, {
                kind: 'visit',
                target: chunkTarget(outside),
                name: 'there',
                at: outside,
            });
        }
        expect(log.signals('dq:grail', world).map(signal => [signal.entry.kind, signal.entry.inside, signal.entry.target])).toEqual([
            ['visit', false, 'chunk:342,437,0'],
        ]);
    });

    test('survives a restart: the log is a file per quest', () => {
        const { log, file } = logIn();
        log.record('dq:grail', world, 'ann', 'ann-1', 2, pelleas);
        const reread = new ObservationLog(file);
        expect(reread.entries('dq:grail')[0]).toMatchObject({ target: 'rs:sir_pelleas', sessions: ['ann-1'] });
        expect(JSON.parse(readFileSync(file('dq:grail'), 'utf8')).entries).toHaveLength(1);
        // Written whole beside it first, and nothing of that left
        expect(readdirSync(dirname(file('dq:grail')))).toEqual(['observations.json']);
    });

    test('a file cut short is put aside, and the log goes on', () => {
        const { log, file } = logIn();
        mkdirSync(dirname(file('dq:grail')), { recursive: true });
        writeFileSync(file('dq:grail'), '{ "entries": [');
        log.record('dq:grail', world, 'ann', 'ann-1', 2, pelleas);
        expect(new ObservationLog(file).entries('dq:grail')).toHaveLength(1);
        expect(readdirSync(dirname(file('dq:grail'))).filter(name => name.includes('unreadable'))).toHaveLength(1);
    });
});
