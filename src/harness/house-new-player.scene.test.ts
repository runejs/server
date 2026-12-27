import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';
import { clickInView } from './util/click-in-view';
import { standBeside } from './util/stand-beside';

/**
 * A house for somebody who has never been saved: their pack comes from the new player's kit and not from a save. The houses' own look at who logs in once fell over
 * its empty places, and with it went whatever other plugins do at a login: nobody new would have seen their pack (26 December 2026).
 */
describe('a house of somebody who has never played before', () => {
    const COINS = gameId('rs:coins');
    const PORTAL = { town: 15478, garden: 13405 };
    const FRONT = new Position(2953, 3224, 0);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const inHouse = (): boolean => home.self.position.x > 6000;
    /** What the client draws in the pack, and what the server has there. */
    const packs = async (): Promise<[drawn: number[], held: number[]]> => {
        const drawn = (await player.look(0)).inventory.map(({ id }) => id);
        const held = home.self.inventory.items.flatMap(item => (item ? [item.itemId] : []));
        return [drawn.sort((a, b) => a - b), held.sort((a, b) => a - b)];
    };
    const enter = async (): Promise<void> => {
        home.self.teleport(FRONT.copy());
        await time.advance(3);
        await home.use(PORTAL.town, 'Enter');
        await home.choose('Go to your house');
        await home.until(inHouse);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2612 });
        scene.placePlayer({ newPlayer: true });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await time.advance(3);
        // The picture in which one makes oneself up
        home.self.interfaceState.closeAllSlots();
        await time.advance(1);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('begins with a pack they can see, whose other places are empty and not nothing at all', async () => {
        const [drawn, held] = await packs();
        expect(held.length).toBeGreaterThan(0);
        expect(drawn).toEqual(held);
        expect(home.self.inventory.items.filter(item => item === undefined)).toEqual([]);
    });

    it('is bought of the agent, gone into and left by its portal', async () => {
        home.self.giveItem({ itemId: COINS, amount: 1000 });
        const coins = home.held(COINS);
        home.self.teleport(new Position(3240, 3474, 0));
        await time.advance(3);
        const agent = scene.world
            .findNpcsByKey('rs:estate_agent')
            .find(({ position }) => position.distanceBetween(home.self.position) < 8)!;
        await standBeside(scene, time, agent);
        const seen = (await player.look(5)).entities.find(({ type, index }) => type === 'npc' && index === agent.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        expect(await talkThrough(player, time, ['How can I get a house?', 'Yes please!'])).toContain(
            'you will find your house ready for you',
        );
        expect(coins - home.held(COINS)).toBe(1000);
        expect((home.self.savedMetadata.house as OwnedHouse).rooms).toHaveLength(2);

        await enter();
        const [drawn, held] = await packs();
        expect(drawn).toEqual(held);
        await home.use(PORTAL.garden, 'Enter');
        await home.until(() => !inHouse());
    });

    it('is there when they log out in it and come back, with their pack', async () => {
        await enter();
        await scene.relog(time);
        await time.advance(3);
        expect(inHouse()).toBe(false);
        const [drawn, held] = await packs();
        expect(held.length).toBeGreaterThan(0);
        expect(drawn).toEqual(held);
        await enter();
        expect(inHouse()).toBe(true);
    });
});
