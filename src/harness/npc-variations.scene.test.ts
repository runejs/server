import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * A variation of an NPC's config is that NPC: Lumbridge's men rs:man:0 and rs:man:1 (ids 2 and 3, the variations of
 * rs:man in generic-humans.json) answer as rs:man does, with the town's greeting, where no hook named them and they said
 * "not interested in talking" (review/npc-talk-coverage.md).
 */
describe('variations of an NPC answer as the NPC', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};

    const talkTo = async (npc: Npc): Promise<string> => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, ['Do you want to trade?']);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 65 });
        npcs.man0 = await scene.spawnNpc('rs:man:0', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.man1 = await scene.spawnNpc('rs:man:1', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('knows they are variations of rs:man', () => {
        expect(findNpc('rs:man:0')!.variationOf).toBe('rs:man');
        expect(findNpc('rs:man:1')!.variationOf).toBe('rs:man');
        expect(findNpc('rs:man')!.variationOf).toBeUndefined();
    });

    it.each(['man0', 'man1'])('has %s answer as a man of the town, not "not interested"', async which => {
        const said = await talkTo(npcs[which]);
        expect(said).toContain("Hello, how's it going?");
        expect(said).not.toContain('not interested in talking');
    });
});
