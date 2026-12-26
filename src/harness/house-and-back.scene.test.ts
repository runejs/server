import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { giveHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Into one's own house by a tablet and out again by a spell: the scenery outside answers as before. It did not until the player
 * logged in anew, for the server went on looking for what they clicked among the rooms of the house.
 */
const VARROCK = (192 << 16) | 12;
const IN_THE_BANK = { x: 3185, y: 3436 };
const BANK = 12;

describe('a player back from their house', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 499 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { magic: 60 },
            inventory: [
                { itemId: gameId('rs:teleport_to_house'), amount: 1 },
                { itemId: gameId('rs:law_rune'), amount: 1 },
                { itemId: gameId('rs:air_rune'), amount: 3 },
                { itemId: gameId('rs:fire_rune'), amount: 1 },
            ],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the scenery answer again', async () => {
        giveHouse(self());
        await player.click('item:0', 'Break');
        await time.advance(8);
        expect(self().position.x).toBeGreaterThan(6400);
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${VARROCK}`);
        await time.advance(8);
        expect(self().position.x).toBeLessThan(6400);

        self().teleport(new Position(IN_THE_BANK.x, IN_THE_BANK.y, 0));
        await time.advance(3);
        const booth = (await player.look(4)).entities.find(({ options }) => options?.includes('Use-quickly'))!;
        await clickInView(player, time, booth.ref, 'Use-quickly');
        await time.advance(4);
        expect((await player.interfaces()).interfaces.screen).toBe(BANK);
    }, 200_000);
});
