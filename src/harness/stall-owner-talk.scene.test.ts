import type { Npc } from '@engine/world/actor/npc';
import { rememberStallTheft } from '@plugins/skills/thieving/stall-memory';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * A stall's owner talked to by a player they remember robbing their stall raises the alarm instead of talking (Lost
 * City 377's stall_owner_alert_guards, thieving's stall-memory): an Ardougne baker (a variant of rs:baker in the stall
 * data), the silk merchant, the Varrock tea seller; the silver merchant only scolds (silver_merchant.rs2).
 */
describe('stall owners who remember a theft', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc): Promise<{ said: string; overhead: string[] }> => {
        const overhead: string[] = [];
        const say = jest.spyOn(npc, 'say').mockImplementation(line => {
            overhead.push(line);
        });
        try {
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
            await clickInView(player, time, seen.ref, 'Talk-to');
            const said = await talkThrough(player, time, [], 12);
            await time.advance(3);
            return { said, overhead };
        } finally {
            say.mockRestore();
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 85 });
        npcs.baker = await scene.spawnNpc('rs:ardougne_baker:0', { x: 3219, y: 3220 }, 'EAST');
        npcs.silk = await scene.spawnNpc('rs:silk_merchant', { x: 3225, y: 3220 }, 'WEST');
        npcs.tea = await scene.spawnNpc('rs:tea_seller', { x: 3219, y: 3216 }, 'EAST');
        npcs.silver = await scene.spawnNpc('rs:silver_merchant', { x: 3225, y: 3216 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        for (const stall of ['rs:object/2561', 'rs:object/2560', 'rs:object/635', 'rs:object/2565']) {
            rememberStallTheft(self(), stall);
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the baker, the silk merchant and the tea seller call the guards instead of talking', async () => {
        for (const owner of [npcs.baker, npcs.silk, npcs.tea]) {
            const { said, overhead } = await talkTo(owner);
            expect(overhead).toEqual(["You're the one who stole something from me!", 'Guards guards!']);
            expect(said).toBe('');
        }
    });

    it('has the silver merchant only scold the thief', async () => {
        const { said, overhead } = await talkTo(npcs.silver);
        expect(overhead).toEqual(["You stole from me. Talk to me when you've considered your actions!"]);
        expect(said).toBe('');
    });
});
