import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * West Ardougne's recruiter calls for King Tyras's army, the two citizens near him heckle, and a tomato is thrown at
 * him (review npc-talk-coverage.md).
 */
describe("West Ardougne's recruiter", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let recruiter: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 80 });
        recruiter = await scene.spawnNpc('rs:recruiter', { x: 3224, y: 3220 }, 'WEST');
        await scene.spawnNpc('rs:man:728', { x: 3219, y: 3216 }, 'EAST');
        await scene.spawnNpc('rs:man:729', { x: 3225, y: 3216 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the citizens heckle him and someone throw a tomato', async () => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === recruiter.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, []);
        expect(said).toContain('Citizens of West Ardougne! King Tyras needs you for his Royal Army!');
        expect(said).toContain('Plague bringer!');
        expect(said).toContain('King Tyras is scum!');
        expect(said).toContain('Tyras will be informed of these words of treason!');
        expect(said).toContain('Someone throws a tomato at the recruiter.');
        const { mods } = self().instance.getTileModifications(recruiter.position);
        const tomato = mods.worldItems.find(item => item.itemId === findItem('rs:tomato')!.gameId);
        expect(tomato?.owner).toBe(self());
    });
});
