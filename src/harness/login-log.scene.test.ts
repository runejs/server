import { handleAdminRequest } from '@server/admin/admin-server';
import type { LoginEntry } from '../plugins/player/login-log';
import { Scene } from './scene';

/**
 * Logging in through the client is recorded, and the admin channel hands the record to whoever watches the server:
 * a brand-new account here, so it is marked as one.
 */
describe('the login log', () => {
    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 19 });
        scene.placePlayer({ newPlayer: true });
        const { time } = await scene.begin();
        await time.advance(4);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('records the login and returns it after the last id the watcher saw', async () => {
        const all = (await handleAdminRequest({ op: 'player_logins' })) as { latest: number; logins: LoginEntry[] };
        expect(all.logins).toEqual([expect.objectContaining({ username: scene.username, newAccount: true })]);
        expect(all.logins[0].id).toBe(all.latest);

        const since = (await handleAdminRequest({ op: 'player_logins', after: all.latest })) as { logins: LoginEntry[] };
        expect(since.logins).toEqual([]);
    });
});
