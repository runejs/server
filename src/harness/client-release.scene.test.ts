import { logger } from '@runejs/common';
import { serverConfig } from '@server/game/game-server';
import { Scene } from './scene';

/**
 * The release id at login (docs/CLIENT-RELEASES.md), with the harness's client: a development build, which sends no
 * release id. A server with a minimumClientRelease answers its login "updated" (code 6) before any game session; a
 * server with none lets it in.
 */
describe('a client release checked at login', () => {
    let scene: Scene | null = null;

    afterEach(async () => {
        serverConfig.minimumClientRelease = undefined;
        await scene?.destroy();
        scene = null;
    });

    const boot = async (minimumClientRelease: number | undefined) => {
        scene = await Scene.create({ seed: 21 });
        // Read by the login server at each login
        serverConfig.minimumClientRelease = minimumClientRelease;
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        return scene;
    };

    it('turns away a client that sends no release id, at login, with "updated"', async () => {
        const logged: string[] = [];
        const spy = jest.spyOn(logger, 'info').mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
        try {
            const refused = await boot(26121801);
            await expect(refused.begin()).rejects.toThrow('the login was refused');
            expect(refused.world.findPlayer(refused.username)).toBeNull();
            expect(logged).toContain(
                `${refused.username} was turned away at login: its client sends no release id, and this server needs release 26121801 or later`,
            );
        } finally {
            spy.mockRestore();
        }
    });

    it('lets it in when the server sets no minimum', async () => {
        const open = await boot(undefined);
        await open.begin();
        expect(open.world.findPlayer(open.username)).not.toBeNull();
    });
});

const releaseClient = process.env.RUNEJS_RELEASE_CLIENT_DIR;
const describeWithReleaseClient = releaseClient ? describe : describe.skip;

/**
 * A client that sends its release id (RUNEJS_RELEASE_CLIENT_DIR names one with the harness op `release`, which makes
 * it present an id and a download link as a release jar would; skipped otherwise): at the server's minimum or later
 * it logs in; older, it is answered "updated" at login and shows its player where to get the new client; with no
 * minimum it logs in too.
 */
describeWithReleaseClient('a release client checked at login', () => {
    const MINIMUM = 26121801;
    const DOWNLOAD = 'https://example.invalid/runejs-client.jar';
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let scene: Scene | null = null;

    beforeAll(() => {
        process.env.RUNEJS_CLIENT_DIR = releaseClient;
    });

    afterEach(async () => {
        serverConfig.minimumClientRelease = undefined;
        await scene?.destroy();
        scene = null;
    });

    afterAll(() => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    const boot = async (minimumClientRelease: number | undefined, releaseId: number) => {
        scene = await Scene.create({ seed: 22, clientRelease: { id: releaseId, downloadUrl: DOWNLOAD } });
        serverConfig.minimumClientRelease = minimumClientRelease;
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        return scene;
    };

    it('lets a release at the minimum in, and logs which release it is', async () => {
        const logged: string[] = [];
        const spy = jest.spyOn(logger, 'info').mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
        try {
            const current = await boot(MINIMUM, MINIMUM);
            await current.begin();
            expect(current.world.findPlayer(current.username)).not.toBeNull();
            expect(logged).toContain(`Login request: ${current.username} (release ${MINIMUM})`);
        } finally {
            spy.mockRestore();
        }
    });

    it('answers an older release "updated" at login, and the client shows where to get the new one', async () => {
        const older = await boot(MINIMUM, 26121702);
        await expect(older.begin()).rejects.toThrow(`the login was refused: RuneJS has been updated. / Get the new client: / ${DOWNLOAD}`);
        expect(older.world.findPlayer(older.username)).toBeNull();
    });

    it('lets any release in when the server sets no minimum', async () => {
        const open = await boot(undefined, 26121702);
        await open.begin();
        expect(open.world.findPlayer(open.username)).not.toBeNull();
    });
});
