import { gameId } from '@engine/config/item-keys';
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
    let second: LiveSession;
    let online: string[];
    let secondTruth: Awaited<ReturnType<NonNullable<LiveSession['admin']>['truth']>>;
    let secondSeen: Awaited<ReturnType<LiveSession['player']['look']>>;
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

        // Just logged in, the client still has updates of earlier ticks to read, which would count as well
        await session.time.advance(5);
        tickBefore = session.time.tick;
        advanced = await session.time.advance(3);
        seen = await session.player.look(2);
        truth = await session.admin!.truth(USERNAME);

        await session.admin!.giveItem(USERNAME, gameId('rs:logs'));
        gained = await session.time.until({ observation: 'inventory.gained', where: { name: 'Logs' }, maxTicks: 5 });

        second = await LiveSession.connect({ gamePort: harness.gamePort, adminPort: harness.adminPort! });
        online = (await second.admin!.status()).players.map(player => player.username);
        secondTruth = await second.admin!.truth(second.username);
        secondSeen = await second.player.look(0);
    });

    afterAll(async () => {
        await second.disconnect();
        await session.disconnect();
        await harness.close();
    });

    describe('advance(3)', () => {
        // The server ticks on its own timer: it may tick once between the tick read before the call and the call's
        // arrival (more often on a loaded machine), so the window measured from that read is three ticks or four
        const elapsed = () => advanced.tick - tickBefore;

        it('waits for three server ticks, give or take the one a real-time server may take before the call lands', () => {
            expect(elapsed()).toBeGreaterThanOrEqual(3);
            expect(elapsed()).toBeLessThanOrEqual(4);
        });

        it('sees the sync update of every tick it waited', () => {
            const syncs = advanced.observations.filter(o => o.type === 'message.UpdatePlayers').length;
            expect(syncs).toBeGreaterThanOrEqual(3);
            expect(syncs).toBeLessThanOrEqual(elapsed());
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

    describe('a second session that names no account', () => {
        it("logs in as this session's own agent account", () => {
            expect(second.username).toMatch(/^claude[a-z0-9]{4}$/);
        });

        it('is online alongside the first', () => {
            expect(online).toEqual(expect.arrayContaining([USERNAME, second.username]));
        });

        it('was created at the default spawn, as a returning player', () => {
            expect(secondTruth.player.position).toEqual({ x: 3231, y: 3239, level: 0 });
        });

        it('sees the game and not the character-design screen', () => {
            expect(secondSeen.interfaces.screen).toBeNull();
            expect(secondSeen.self.position).toEqual({ x: 3231, y: 3239 });
        });
    });
});
