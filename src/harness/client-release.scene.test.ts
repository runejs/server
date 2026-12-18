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
