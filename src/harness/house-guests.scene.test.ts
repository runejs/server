import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';

/** Two players and one house, each with a client: a friend let in by name, what keeps them out, and out with them when the owner says so or goes. */
describe('a friend in the house', () => {
    const FRONT = { x: 2953, y: 3224 };
    const PORTAL = 15478;
    const EXIT = 13405;
    const CHAIR = 13584;
    const [HOST, GUEST] = ['harness', 'harness2'];
    const HOUSE_OPTIONS = 398;
    const EXPEL = 15;

    let scene: Scene;
    let player: PlayerChannel;
    let friend: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;
    let visitor: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const isIn = ({ position }: Player): boolean => position.x > 6000;
    const settle = (): Promise<void> => home.settle([{ kind: 'parlour', x: 0, y: 1, turn: 0, pieces: { chair_1: 'oak_chair' } }]);
    /** Has the friend ask for the house at the portal, by its owner's name. */
    const visit = async (name = HOST): Promise<void> => {
        visitor.self.teleport(new Position(FRONT.x, FRONT.y, 0));
        await time.advance(3);
        await visitor.use(PORTAL, 'Enter');
        await visitor.choose("Go to a friend's house");
        await time.advance(1);
        await friend.say(name);
        await time.advance(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1916 });
        scene.placePlayer({ at: FRONT });
        scene.placeSecondPlayer({ at: { x: FRONT.x + 1, y: FRONT.y } });
        const begun = await scene.begin();
        player = begun.player;
        friend = begun.second!;
        time = begun.time;
        home = new AtHome(scene, player, time);
        visitor = new AtHome(scene, friend, time, GUEST);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is not let into the house of somebody who is not at home, or whom nobody knows', async () => {
        await visit();
        expect(await visitor.chat()).toContain('This player is not at home right now.');
        await visit('nobody');
        expect(await visitor.chat()).toContain('This player is not online.');
        expect(isIn(visitor.self)).toBe(false);
    });

    it('is let in by name, to stand with the owner among the same things', async () => {
        await settle();
        await visit();
        expect(isIn(visitor.self)).toBe(true);
        expect(await visitor.see(CHAIR)).toHaveLength(1);
        const seen = (await player.look(15)).entities.filter(({ type }) => type === 'player');
        expect(seen.length).toBeGreaterThanOrEqual(1);
        // Nobody builds or locks another's house
        await visitor.use(EXIT, 'Lock');
        await time.advance(3);
        expect(await visitor.chat()).toContain('This is not your house.');
        expect(house().locked).toBeUndefined();
    });

    it('is out before the portal with one press of a button', async () => {
        await player.openTab(11);
        await time.advance(1);
        await player.click(`widget:${(261 << 16) | 5}`);
        await time.advance(1);
        await home.press(HOUSE_OPTIONS, EXPEL);
        await time.advance(2);
        expect(isIn(visitor.self)).toBe(false);
        expect(isIn(home.self)).toBe(true);
        expect(visitor.self.position.distanceBetween(new Position(FRONT.x, FRONT.y, 0))).toBeLessThan(6);
    });

    it('is kept out by the lock, and by building mode', async () => {
        await home.standIn({ x: 0, y: 0 }, { x: 3, y: 5 });
        await home.use(EXIT, 'Lock');
        await time.advance(3);
        expect(house().locked).toBe(true);
        await visit();
        expect(await visitor.chat()).toContain('The other player has locked their house.');
        await home.use(EXIT, 'Lock');
        await time.advance(3);
        await home.settle([], true);
        await visit();
        expect(await visitor.chat()).toContain('This player is in building mode.');
        expect(isIn(visitor.self)).toBe(false);
    });

    it('is not left behind in the house its owner leaves', async () => {
        await settle();
        await visit();
        expect(isIn(visitor.self)).toBe(true);
        await home.standIn({ x: 0, y: 0 }, { x: 3, y: 5 });
        expect(home.self.position.y).toBe(GARDEN.y + 5);
        await home.use(EXIT, 'Enter');
        await time.advance(3);
        expect([isIn(home.self), isIn(visitor.self)]).toEqual([false, false]);
        expect(visitor.self.arena).toBeNull();
    });
});
