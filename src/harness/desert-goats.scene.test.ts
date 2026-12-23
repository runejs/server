import { gameId } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The desert's goats, that came on 18 October 2006: the herd north-west of Nardah as the world spawns it, and one killed there with
 * the client's own Attack, which leaves its bones and the horn a combat potion is made of (herblore.scene.test.ts has the potion).
 */
describe('the goats of the Kharidian Desert', () => {
    // Waterskin (4)
    const WATERSKIN = 1823;
    const BY_THE_HERD = { x: 3396, y: 2930 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let herd: Look;

    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1810, leaveOutNpcSpawns: [] });
        // Water for the desert's heat
        scene.placePlayer({
            at: BY_THE_HERD,
            skills: { hitpoints: 99, attack: 99, strength: 99, defence: 99 },
            inventory: [WATERSKIN, WATERSKIN],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        herd = await player.look(14);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('stand north-west of Nardah, two of level 23 and a billy goat of 33', () => {
        const goats = herd.entities.filter(entity => entity.type === 'npc' && /goat/i.test(entity.name ?? ''));
        expect(goats.map(goat => goat.name).sort()).toEqual(['Billy Goat', 'Goat', 'Goat']);
        expect(goats.every(goat => goat.options?.includes('Attack'))).toBe(true);
    });

    it('leave bones and a desert goat horn', async () => {
        const goat = scene.world.npcList.find(
            npc => npc?.key === 'rs:goat' && npc.position.withinInteractionDistance(self().position, 14),
        )!;
        setHitpoints(goat, 1);
        const view = (await player.look(14)).entities.find(
            entity => entity.type === 'npc' && entity.at.x === goat.position.x && entity.at.y === goat.position.y,
        )!;
        await player.click(view.ref, 'Attack');
        const lying = () =>
            goat.instance
                .getTileModifications(new Position(goat.position.x, goat.position.y, 0))
                .mods.worldItems.filter(item => !item.removed)
                .map(item => item.itemId);
        for (let tick = 0; tick < 60 && !lying().length; tick++) {
            await time.advance(1);
        }
        expect(lying().sort()).toEqual([gameId('rs:bones'), gameId('rs:desert_goat_horn')].sort());
    });
});
