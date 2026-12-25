import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** A dairy cow milked with and without a bucket: Gillie Groats laughs in her own field only. */
describe('milking a dairy cow', () => {
    const BY_GILLIES_COW = { x: 3253, y: 3274, level: 0 };
    const NORTH_OF_DRAYNOR = { x: 3171, y: 3316, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const messages = (observations: Observation[]): string[] =>
        observations.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message));
    const milk = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
        const cow = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.name === 'Dairy Cow')!;
        await player.click(cow.ref, 'Milk');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        scene.placePlayer({ at: BY_GILLIES_COW });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('makes Gillie laugh in her field, without a bucket', async () => {
        await milk(BY_GILLIES_COW);
        const said = await talkThrough(player, time, [], 60);
        expect(said).toContain("You've never milked a cow before, have you?");
        expect(said).toContain("You're from the city, aren't you...");
        expect(said).toContain('empty bucket.');
    }, 120_000);

    it('only says what is needed anywhere else', async () => {
        await milk(NORTH_OF_DRAYNOR);
        expect(messages((await time.advance(8)).observations)).toContain("You'll need an empty bucket to collect the milk.");
        expect((await player.look(0)).interfaces.chatbox).toBeNull();
    }, 120_000);

    it('fills one bucket after the other, eight ticks apart', async () => {
        server().giveItem(id('rs:bucket'));
        server().giveItem(id('rs:bucket'));
        await milk(BY_GILLIES_COW);
        const filled: number[] = [];
        for (let tick = 0; tick < 24; tick++) {
            if (messages((await time.advance(1)).observations).includes('You milk the cow.')) {
                filled.push(tick);
            }
        }
        expect(filled).toHaveLength(2);
        expect(filled[1] - filled[0]).toBe(8);
        expect(server().inventory.amount(id('rs:bucket_of_milk'))).toBe(2);
        expect(server().inventory.has(id('rs:bucket'))).toBe(false);
    }, 120_000);
});
