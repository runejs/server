import { Scene } from './scene';
import { clickInView } from './util/click-in-view';

const SMALL_NET = 303;

/** Draynor's net and bait spot, at the north end of its stretch of water. */
const SPOT = { x: 3086, y: 3227 };
/** North-east of the spot, across its corner of the shore: the water at 3086,3228 lies between. */
const FROM = { x: 3088, y: 3230 };
/** The shore tile beside the spot, square on to it. */
const BESIDE = { x: 3087, y: 3227 };

/**
 * Clicking a fishing spot whose nearest tile square on to it is round a corner of the water: the route goes round the
 * water, not across it. The map's blocked floor (water) carries no collision flag, and the route search once planned
 * over its corner, which the walk refuses; the player stopped a step out and could not reach the spot.
 */
describe('walking to a fishing spot round a corner of the water', () => {
    const path: Array<{ x: number; y: number }> = [];
    let chat: string[] = [];

    beforeAll(async () => {
        const scene = await Scene.create({ seed: 41 });
        scene.placePlayer({ at: FROM, inventory: [{ itemId: SMALL_NET, amount: 1 }] });
        await scene.spawnNpc('rs:fishing_spot:327', SPOT);
        const { player, time } = await scene.begin();
        try {
            await time.advance(1);
            const spot = (await player.look(8)).entities.find(
                entity => entity.type === 'npc' && entity.at.x === SPOT.x && entity.at.y === SPOT.y,
            )!;
            await clickInView(player, time, spot.ref, 'Net');
            for (let tick = 0; tick < 10; tick++) {
                await time.advance(1);
                const { position } = (await player.look(0)).self;
                path.push({ x: position.x, y: position.y });
            }
            chat = (await player.look(1)).chat.map(line => line.text);
        } finally {
            await scene.destroy();
        }
    }, 180_000);

    it('walks round the water to the tile beside the spot', () => {
        expect(path[path.length - 1]).toEqual(BESIDE);
        expect(path).toContainEqual({ x: BESIDE.x, y: BESIDE.y + 1 });
    });

    it('fishes there, and is never told it cannot reach', () => {
        expect(chat).toContain('You cast out your net...');
        expect(chat).not.toContain("I can't reach that!");
    });
});
