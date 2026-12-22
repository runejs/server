import { spawn } from 'child_process';
import { join } from 'path';
import { World } from '@engine/world/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { STALLED_EXIT_CODE } from '@server/game/stall-watch';

/**
 * A world that has stopped for good ends its process, so that the container starts it again: one whose tick never returns
 * saves its players first; one whose thread is blocked is killed. A slow one, one still starting and one that ticks are
 * left alone. Each is a process of its own, run from the built files as the server is.
 */
const WATCH = join(process.cwd(), 'dist', 'server', 'game', 'stall-watch.js');
const LOOK = '{ everyMs: 100, looks: 8, graceMs: 700 }';

const run = (world: string, forMs = 6000): Promise<{ code: number | null; signal: string | null; out: string }> =>
    new Promise(resolve => {
        const child = spawn(process.execPath, [
            '-e',
            `const { watchForStall } = require(${JSON.stringify(WATCH)});
             let tick = 0;
             const end = watchForStall(() => tick, () => console.log('SAVED at tick ' + tick), ${LOOK});
             setTimeout(() => { console.log('STILL RUNNING'); process.exit(0); }, ${forMs});
             ${world}`,
        ]);
        let out = '';
        child.stdout.on('data', data => (out += data));
        child.stderr.on('data', data => (out += data));
        child.on('close', (code, signal) => resolve({ code, signal, out }));
    });

describe('a world that has stopped', () => {
    it('saves its players and ends, when its tick never returns', async () => {
        const { code, out } = await run('const go = setInterval(() => { if (++tick === 5) clearInterval(go); }, 100);');
        expect(out).toContain('the world has not ticked for 0.8 seconds, since tick 5');
        expect(out).toContain('SAVED at tick 5');
        expect(code).toBe(STALLED_EXIT_CODE);
    }, 30_000);

    it('is killed, and says so, when its thread is blocked', async () => {
        const { signal, out } = await run('setInterval(() => { if (++tick === 5) { setTimeout(() => { while (true); }, 600); } if (tick > 5) tick = 5; }, 100);');
        expect(out).toContain('the main thread did not answer');
        expect(out).not.toContain('SAVED');
        expect(signal).toBe('SIGKILL');
    }, 30_000);

    it.each([
        ['ticks', 'setInterval(() => tick++, 100);'],
        ['has yet to tick, however long it starts', ''],
        ['is slow, and ticks again', 'let slow = 0; setInterval(() => { slow++; if (slow % 10 < 5) tick++; }, 100);'],
        ['is shutting down as asked', 'const go = setInterval(() => { if (++tick === 5) { clearInterval(go); end(); } }, 100);'],
    ])('is left alone when it %s', async (_when, world) => {
        const { code, out } = await run(world, 3500);
        expect(out).toContain('STILL RUNNING');
        expect(out).not.toContain('STALL WATCH');
        expect(code).toBe(0);
    }, 30_000);

    it('is left running when it ticks again just as it is given up on', async () => {
        // Blocked for a second, past the eighth look, then ticking before it reads what the watch sent
        const block = 'const until = Date.now() + 1000; while (Date.now() < until); tick++;';
        const { code, out } = await run(`setInterval(() => { if (++tick === 5) { ${block} } }, 100);`, 4000);
        expect(out).toContain('the world ticks again');
        expect(out).not.toContain('SAVED');
        expect(out).toContain('STILL RUNNING');
        expect(code).toBe(0);
    }, 30_000);

    it('saves every player it can, though one of them fails', () => {
        const world = new World(new ManualTickDriver());
        const saved: string[] = [];
        const player = (username: string, fails = false) => ({
            username,
            save: () => {
                if (fails) throw new Error('a broken save');
                saved.push(username);
            },
        });
        [player('a'), player('b', true), player('c')].forEach((each, index) => (world.playerList[index] = each as any));
        world.saveOnlinePlayers();
        expect(saved).toEqual(['a', 'c']);
    });
});
