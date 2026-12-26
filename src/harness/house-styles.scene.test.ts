import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';
import { standBeside } from './util/stand-beside';

/** A house moved to another town and rebuilt in another style by the estate agent, through the client: paid for once, and all that was built still there. */
describe('a house moved and redecorated', () => {
    const COINS = gameId('rs:coins');
    const Portal = { taverley: 15477 };
    const TAVERLEY = { x: 2893, y: 3465 };
    // The wall its rooms have in the map: the one the house puts in where a doorway is shut is another, and two rooms have none
    const Whitewashed = { window: 13005, wall: 1415, doors: [13006, 13007], open: [13008, 13009] };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const ask = async (...choices: string[]): Promise<string> => {
        home.self.teleport(new Position(3240, 3474, 0));
        await time.advance(3);
        const agent = scene.world
            .findNpcsByKey('rs:estate_agent')
            .find(({ position }) => position.distanceBetween(home.self.position) < 8)!;
        await standBeside(scene, time, agent);
        const seen = (await player.look(5)).entities.find(({ type, index }) => type === 'npc' && index === agent.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1913 });
        scene.placePlayer({
            at: { x: 3240, y: 3474 },
            skills: { construction: 25 },
            inventory: [{ itemId: COINS, amount: 13_000 }],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        home.self.savedMetadata.house = {
            town: 'rimmington',
            style: 'basic_wood',
            rooms: [
                { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } },
                { kind: 'parlour', x: 0, y: 1, level: 0, turn: 0, pieces: { chair_1: 'oak_chair' } },
            ],
        } satisfies OwnedHouse;
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is moved to Taverley for 5,000 coins, and not to where its owner lacks the level for', async () => {
        const refused = await ask('Can you move my house please?', 'Rellekka (10,000)');
        expect(refused).toContain('You need to have level 30.');
        expect(await ask('Can you move my house please?', 'Taverley (5,000)')).toContain('Your house has been moved to Taverley.');
        expect([house().town, home.held(COINS)]).toEqual(['taverley', 8000]);
    });

    it('is redecorated for 7,500, once', async () => {
        const [asks, wanted] = ['Can you redecorate my house please?', 'Whitewashed stone (7,500)'];
        expect(await ask(asks, wanted)).toContain('Your house has been redecorated.');
        expect(await ask(asks, wanted)).toContain('Your house is already in that style!');
        expect([house().style, home.held(COINS)]).toEqual(['whitewashed_stone', 500]);
        expect(await ask(asks, 'Basic wood (5,000)')).toContain('Hmph. Come back when you have 5,000 coins.');
        expect(house().style).toBe('whitewashed_stone');
    });

    it('is entered in Taverley, in its new walls, with the chair in it, and left there again', async () => {
        home.self.teleport(new Position(TAVERLEY.x, TAVERLEY.y, 0));
        await time.advance(3);
        await home.use(Portal.taverley, 'Enter');
        await home.choose('Go to your house');
        await home.until(() => home.self.position.x > 6000);
        await time.advance(3);
        expect(home.standing(Whitewashed.window)).toBeGreaterThan(0);
        expect(home.standing(Whitewashed.wall)).toBeGreaterThan(0);
        expect(await home.see(13584)).toHaveLength(1);
        const leaves = (await home.see(...Whitewashed.doors)).filter(({ at }) => at.y === GARDEN.y + 8);
        expect(leaves).toHaveLength(2);
        await clickInView(player, time, leaves[0].ref, 'Open');
        await home.until(async () => (await home.see(...Whitewashed.open)).length === 2);
        await player.walkTo(GARDEN.x + 3, GARDEN.y + 9);
        await time.advance(8);
        expect(home.self.position.y).toBe(GARDEN.y + 9);
        await home.standIn({ x: 0, y: 0 }, { x: 3, y: 5 });
        await home.use(13405, 'Enter');
        await home.until(() => home.self.position.x < 6000);
        expect(Math.abs(home.self.position.x - TAVERLEY.x) + Math.abs(home.self.position.y - TAVERLEY.y)).toBeLessThan(6);
    });
});
