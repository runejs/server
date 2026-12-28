import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as rolls from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The skill tutors of 27 September 2006, Fritz the Glassblower and Lumbridge Swamp's fishing spots
 * (research/SKILL-TUTORS-2006.md). Our cache's own map has a "?" icon by each of them; where exactly each stands and
 * how far it wanders is recorded (OSRS cap1718 and others).
 */
describe('the skill tutors', () => {
    const QUESTION_MARK = 7054;
    const SPOT = 'rs:fishing_spot:4908';
    const TUTORS: [key: string, icon: [x: number, y: number, level: number]][] = [
        ['rs:melee_combat_tutor', [3218, 3238, 0]],
        ['rs:ranged_combat_tutor', [3218, 3238, 0]],
        ['rs:magic_combat_tutor', [3218, 3238, 0]],
        ['rs:cooking_tutor', [3230, 3196, 0]],
        ['rs:crafting_tutor', [3211, 3212, 1]],
        ['rs:fishing_tutor', [3244, 3157, 0]],
        ['rs:mining_tutor', [3225, 3148, 0]],
        ['rs:prayer_tutor', [3244, 3214, 0]],
        ['rs:smithing_apprentice', [3226, 3253, 0]],
        ['rs:woodsman_tutor', [3227, 3246, 0]],
        ['rs:banker_tutor', [3208, 3221, 2]],
        ['rs:master_smithing_tutor', [3186, 3423, 0]],
        ['rs:fritz_the_glassblower', [2832, 3349, 0]],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const npcs = (key: string): Npc[] => activeWorld.npcList.filter((npc): npc is Npc => npc?.key === key);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [gameId('rs:small_fishing_net')] });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(TUTORS)('%s is there, once, by a "?" of our own map', async (key, [x, y, level]) => {
        const icon = new Position(x, y, level);
        const { filestoreLandscapeObjects } = activeWorld.chunkManager.getChunkForWorldPosition(icon);
        const there = [...filestoreLandscapeObjects.values()].filter(object => object.x === x && object.y === y && object.level === level);
        expect(there.map(object => object.objectId)).toContain(QUESTION_MARK);

        const [tutor, another] = npcs(key);
        expect(another).toBeUndefined();
        expect(tutor.position.level).toBe(level);
        expect(Math.max(Math.abs(tutor.position.x - x), Math.abs(tutor.position.y - y))).toBeLessThanOrEqual(5);

        self().teleport(new Position(x, y, level));
        await time.advance(4);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.id === tutor.id);
        expect(seen?.options).toContain('Talk-to');
    });

    it('five spots lie along the swamp, and shrimps are netted there', async () => {
        expect(npcs(SPOT)).toHaveLength(5);
        const spot = npcs(SPOT).find(({ position }) => position.x === 3244 && position.y === 3150)!;
        self().teleport(new Position(3243, 3150, 0));
        await time.advance(4);
        const target = (await player.look(12)).entities.find(
            entity => entity.type === 'npc' && entity.id === spot.id && entity.at.x === 3244 && entity.at.y === 3150,
        )!;
        // At Fishing 1 a try gives in 49 of 256, and ten that miss in a row are no rarity: here the second one gives
        const tries = jest.spyOn(rolls, 'statRandom').mockReturnValue(true).mockReturnValueOnce(false);
        await clickInView(player, time, target.ref, 'Net');
        for (let tick = 0; tick < 60 && !self().inventory.has(gameId('rs:raw_shrimp')); tick++) {
            await time.advance(1);
        }
        expect(tries).toHaveBeenCalledTimes(2);
        tries.mockRestore();
        expect(self().inventory.has(gameId('rs:raw_shrimp'))).toBe(true);
    });
});
