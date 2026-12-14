import { serverConfig } from '@server/game/game-server';
import { Scene } from './scene';

/**
 * A server that only takes invited players, as one reachable from the internet should: a new name that is not on
 * the list is refused at login like a wrong password, an invited one creates its account, and an account that
 * exists logs in whether or not its name is on the list.
 */
describe('a server that only takes invited players', () => {
    let scene: Scene | null = null;

    const boot = async (invited: string[], placement: Parameters<Scene['placePlayer']>[0]) => {
        scene = await Scene.create({ seed: 13 });
        serverConfig.newAccounts = 'invited';
        serverConfig.invitedPlayers = invited;
        scene.placePlayer(placement);
        return scene;
    };

    afterEach(async () => {
        await scene?.destroy();
        scene = null;
    });

    it('refuses a new name that is not invited', async () => {
        const uninvited = await boot(['someone_else'], { newPlayer: true });
        await expect(uninvited.begin()).rejects.toThrow('the login was refused');
        expect(uninvited.world.findPlayer(uninvited.username)).toBeNull();
    });

    it('lets an invited name create its account', async () => {
        const invited = await boot(['Someone_Else', 'HARNESS'], { newPlayer: true });
        await invited.begin();
        expect(invited.world.findPlayer(invited.username)).not.toBeNull();
    });

    it('lets an account that exists log in, invited or not', async () => {
        const existing = await boot([], { at: { x: 3222, y: 3218 } });
        await existing.begin();
        expect(existing.world.findPlayer(existing.username)).not.toBeNull();
    });
});
