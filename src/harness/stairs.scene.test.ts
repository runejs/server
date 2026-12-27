import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Staircases land where the game put the far end, not straight above: up and down Camelot's west stair, through
 * all three floors of Keep Le Faye, walking from one flight to the next, and of Lumbridge castle, and up and down
 * the Seers' pub stairs from beside them.
 */
describe('staircases', () => {
    type Where = { x: number; y: number; level: number };

    const climb = async (
        player: PlayerChannel,
        time: Lockstep,
        id: number,
        x: number,
        y: number,
        option: string,
        approach?: { x: number; y: number },
    ): Promise<Where> => {
        if (approach) {
            // The camera shows only a few tiles south of the player, so walk up to a flight that lies far south
            await player.walkTo(approach.x, approach.y);
            await time.advance(12);
        }
        const look = await player.look(12);
        const stairs = look.entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
        if (!stairs) {
            throw new Error(`No staircase ${id} at ${x},${y} in view.`);
        }
        const from = (await player.look(0)).self.level;
        await player.click(stairs.ref, option);
        // A flight is climbed from its foot, which may be round the far side of it
        for (let tick = 0; tick < 30; tick++) {
            await time.advance(1);
            const self = (await player.look(0)).self;
            if (self.level !== from) {
                // Settled on the landing
                await time.advance(2);
                break;
            }
        }
        const self = (await player.look(0)).self;
        return { ...self.position, level: self.level };
    };

    describe('Camelot castle', () => {
        let scene: Scene;
        let up: Where;
        let down: Where;

        beforeAll(async () => {
            scene = await Scene.create({ seed: 8 });
            scene.placePlayer({ at: { x: 2752, y: 3508 } });
            const { player, time } = await scene.begin();
            up = await climb(player, time, 1725, 2750, 3510, 'Climb-up');
            down = await climb(player, time, 1726, 2750, 3511, 'Climb-down');
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('lands on the first floor beyond the stair', () => {
            expect(up).toEqual({ x: 2750, y: 3513, level: 1 });
        });

        it('comes back down at its foot', () => {
            expect(down).toEqual({ x: 2750, y: 3509, level: 0 });
        });
    });

    describe('Keep Le Faye', () => {
        let scene: Scene;
        const landings: Where[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: 9 });
            scene.placePlayer({ at: { x: 2766, y: 3404 } });
            const { player, time } = await scene.begin();
            landings.push(await climb(player, time, 1722, 2769, 3404, 'Climb-up'));
            landings.push(await climb(player, time, 1722, 2769, 3398, 'Climb-up', { x: 2767, y: 3400 }));
            landings.push(await climb(player, time, 1723, 2769, 3399, 'Climb-down'));
            landings.push(await climb(player, time, 1723, 2769, 3405, 'Climb-down'));
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('climbs to the top and back down again', () => {
            expect(landings).toEqual([
                { x: 2769, y: 3407, level: 1 },
                { x: 2769, y: 3401, level: 2 },
                { x: 2769, y: 3397, level: 1 },
                { x: 2769, y: 3403, level: 0 },
            ]);
        });
    });
    describe('Lumbridge castle', () => {
        let scene: Scene;
        const landings: Where[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: 10 });
            // In the castle's south wing, east of the south staircase
            scene.placePlayer({ at: { x: 3207, y: 3210 } });
            const { player, time } = await scene.begin();
            landings.push(await climb(player, time, 1738, 3204, 3207, 'Climb-up', { x: 3205, y: 3209 }));
            landings.push(await climb(player, time, 1739, 3204, 3207, 'Climb-up'));
            landings.push(await climb(player, time, 1740, 3205, 3208, 'Climb-down'));

            // The middle flight goes both ways, and asks which as the game does
            const stairs = (await player.look(8)).entities.find(
                e => e.type === 'object' && e.id === 1739 && e.at.x === 3204 && e.at.y === 3207,
            );
            await player.click(stairs!.ref, 'Climb');
            const chat = new Conversation(player, time);
            await chat.until('Climb up or down the stairs?');
            await chat.click('Climb down the stairs.');
            await time.advance(2);
            const { self } = await player.look(0);
            landings.push({ ...self.position, level: self.level });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('climbs the south staircase to the top and back down, landing north of it on the way up and east of it on the way down', () => {
            expect(landings).toEqual([
                { x: 3205, y: 3209, level: 1 },
                { x: 3205, y: 3209, level: 2 },
                { x: 3206, y: 3208, level: 1 },
                { x: 3206, y: 3208, level: 0 },
            ]);
        });
    });

    describe('Seers Village pub', () => {
        let scene: Scene;
        const landings: Where[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: 13 });
            // West of the staircase, which is climbed from that side as well as from its foot
            scene.placePlayer({ at: { x: 2695, y: 3496 } });
            const { player, time } = await scene.begin();
            landings.push(await climb(player, time, 1738, 2698, 3496, 'Climb-up'));
            landings.push(await climb(player, time, 1740, 2698, 3496, 'Climb-down'));
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('lands where the game puts the far end, not straight above or below where the player stood', () => {
            expect(landings).toEqual([
                { x: 2698, y: 3495, level: 1 },
                { x: 2697, y: 3496, level: 0 },
            ]);
        });
    });
});
