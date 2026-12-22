import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Rimmington's mine, whose rocks are the 2005 ones, and a Wilderness iron rock (rocks.ts). */
describe('the rocks since 2005', () => {
    const COPPER = { id: 9709, at: { x: 2977, y: 3245 }, empty: 9724 };
    const WILDERNESS_IRON = { id: 14856, at: { x: 2975, y: 3243 } };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.items.filter(item => item?.itemId === gameId(key)).length;
    const ref = (rock: { id: number; at: { x: number; y: number } }) => `object:${rock.id}@${rock.at.x},${rock.at.y}`;
    const chat = async () => (await player.look(0)).chat.map(line => line.text);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        scene.placePlayer({ at: { x: 2976, y: 3244 }, skills: { mining: 60 }, equipment: { main_hand: gameId('rs:rune_pickaxe') } });
        scene.spawnObject({ id: WILDERNESS_IRON.id, at: WILDERNESS_IRON.at });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("mines Rimmington's copper, and the rock empties to its own stone", async () => {
        const before = self().skills.mining.exp;
        await player.click(ref(COPPER), 'Mine');
        const { matched } = await time.until({ observation: 'inventory.gained', where: { id: gameId('rs:copper_ore') }, maxTicks: 60 });
        expect(matched).toBe(true);
        await time.advance(1);
        expect(self().skills.mining.exp - before).toBeCloseTo(17.5);
        const there = (await player.look(3)).entities.filter(
            entity => entity.type === 'object' && entity.at.x === COPPER.at.x && entity.at.y === COPPER.at.y,
        );
        expect(there.map(entity => entity.id)).toContain(COPPER.empty);
        expect(await chat()).toContain('You manage to mine some copper.');
    });

    it('finds iron, not copper, in the Wilderness hobgoblin mine rock', async () => {
        await player.click(ref(WILDERNESS_IRON), 'Prospect');
        await time.advance(6);
        expect(await chat()).toContain('This rock contains iron.');
        await player.click(ref(WILDERNESS_IRON), 'Mine');
        const { matched } = await time.until({ observation: 'inventory.gained', where: { id: gameId('rs:iron_ore') }, maxTicks: 60 });
        expect(matched).toBe(true);
        expect(held('rs:iron_ore')).toBe(1);
    });

    it('takes three pieces from a limestone rock, which then stands whole again', async () => {
        const at = { x: 2977, y: 3243 };
        await self().instance.spawnGameObject({ objectId: 4027, ...at, level: 0, type: 10, orientation: 0 });
        await time.advance(1);
        const shown = async () =>
            (await player.look(4)).entities
                .filter(entity => entity.type === 'object' && entity.at.x === at.x && entity.at.y === at.y)
                .map(entity => entity.id);
        for (const [stage, next] of [
            [4027, 4028],
            [4028, 4029],
            [4029, 4030],
        ]) {
            const before = held('rs:limestone');
            await player.click(`object:${stage}@${at.x},${at.y}`, 'Mine');
            for (let tick = 0; tick < 18 && held('rs:limestone') === before; tick++) {
                await time.advance(1);
            }
            expect(held('rs:limestone')).toBe(before + 1);
            expect(await shown()).toEqual([next]);
        }
        await time.advance(10);
        expect(await shown()).toEqual([4027]);
        // Nothing left over from the first two stages' waits
        await time.advance(40);
        expect(await shown()).toEqual([4027]);
    });

    it('quarries sandstone', async () => {
        const rock = { id: 10946, at: { x: 2977, y: 3242 } };
        self().teleport(new Position(2976, 3242, 0));
        await self().instance.spawnGameObject({ objectId: rock.id, ...rock.at, level: 0, type: 10, orientation: 0 });
        await time.advance(2);
        await player.click(ref(rock), 'Mine');
        for (let tick = 0; tick < 60 && !(await chat()).includes('You manage to quarry some sandstone.'); tick++) {
            await time.advance(1);
        }
        expect(await chat()).toContain('You manage to quarry some sandstone.');
        const pieces = ['rs:sandstone_1kg', 'rs:sandstone_2kg', 'rs:sandstone_5kg', 'rs:sandstone_10kg'];
        expect(pieces.reduce((sum, key) => sum + held(key), 0)).toBe(1);
    });
});
