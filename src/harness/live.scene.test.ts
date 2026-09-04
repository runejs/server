import { itemIds } from '@engine/world/config/item-ids';
import { LiveSession } from './live';
import { writePlacedSave } from './save';
import { type HarnessWorld, bootHarnessWorld } from './server/harness-world';

/**
 * Live mode: a server ticking on its own timer, an admin channel into it, and a client that free-runs at 20 ms.
 * Time is counted from the server's sync updates rather than driven by the harness.
 */
describe('a live client on a real-time server with an admin channel', () => {
    const USERNAME = 'harness';
    const START = { x: 3222, y: 3218 };

    let harness: HarnessWorld;
    let session: LiveSession;
    let tickBefore: number;
    let advanced: Awaited<ReturnType<LiveSession['time']['advance']>>;
    let seen: Awaited<ReturnType<LiveSession['player']['look']>>;
    let truth: Awaited<ReturnType<NonNullable<LiveSession['admin']>['truth']>>;
    let gained: Awaited<ReturnType<LiveSession['time']['until']>>;

    beforeAll(async () => {
        harness = await bootHarnessWorld({ seed: 3, clock: 'realtime', admin: true });
        writePlacedSave(harness.saveDir, USERNAME, { at: START });
        session = await LiveSession.connect({
            gamePort: harness.gamePort,
            adminPort: harness.adminPort!,
            username: USERNAME,
            password: USERNAME,
        });

        tickBefore = session.time.tick;
        advanced = await session.time.advance(3);
        seen = await session.player.look(2);
        truth = await session.admin!.truth(USERNAME);

        await session.admin!.giveItem(USERNAME, itemIds.logs.normal);
        gained = await session.time.until({ observation: 'inventory.gained', where: { name: 'Logs' }, maxTicks: 5 });
    });

    afterAll(async () => {
        await session.disconnect();
        await harness.close();
    });

    describe('advance(3)', () => {
        it('waits for exactly three server ticks', () => {
            expect(advanced.tick - tickBefore).toBe(3);
        });

        it('sees the two sync updates of every tick', () => {
            const syncs = advanced.observations.filter(o => o.type === 'message.UpdatePlayers').length;
            expect(syncs).toBe(3);
        });

        it('tags observations with ticks inside the window', () => {
            expect(advanced.observations.every(o => o.tick >= tickBefore && o.tick < advanced.tick)).toBe(true);
        });
    });

    describe('the player and the admin channel', () => {
        it('agree on where the player stands', () => {
            expect(seen.self.position).toEqual({ x: truth.player.position.x, y: truth.player.position.y });
        });

        it('agree that the player started where the save put them', () => {
            expect(truth.player.position).toEqual({ ...START, level: 0 });
        });
    });

    describe('an item given through the admin channel', () => {
        it('shows up in the client within a tick or two', () => {
            expect(gained.matched).toBe(true);
            expect(gained.ticksElapsed).toBeLessThanOrEqual(2);
        });
    });
});
