import type { Npc } from '@engine/world/actor/npc';
import { rememberStallTheft } from '@plugins/skills/thieving/stall-memory';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Trade on an Ardougne market stall's owner: the stall's shop, unless the owner remembers the player robbing it, when
 * they call the guards instead (Lost City 377's opnpc3 in baker.rs2, silver_merchant.rs2 and the others). The
 * bakers spawn as rs:ardougne_baker:0 and :1, not as the rs:baker the stall data names.
 */
describe('trading with a stall owner', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const tradeWith = async (npc: Npc): Promise<{ shop: number | null; overhead: string[] }> => {
        const overhead: string[] = [];
        const say = jest.spyOn(npc, 'say').mockImplementation(line => {
            overhead.push(line);
        });
        try {
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
            await clickInView(player, time, seen.ref, 'Trade');
            for (let tick = 0; tick < 8 && !(await player.look(0)).interfaces.screen && overhead.length < 2; tick++) {
                await time.advance(1);
            }
            await time.advance(3);
            return { shop: (await player.look(0)).interfaces.screen ?? null, overhead };
        } finally {
            say.mockRestore();
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 86 });
        npcs.baker = await scene.spawnNpc('rs:ardougne_baker:1', { x: 3219, y: 3220 }, 'EAST');
        npcs.silver = await scene.spawnNpc('rs:silver_merchant', { x: 3225, y: 3220 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("opens the Ardougne baker's shop on Trade", async () => {
        const { shop, overhead } = await tradeWith(npcs.baker);
        expect(shop).toBe(300);
        expect(overhead).toEqual([]);
    });

    it('has the baker and the silver merchant call the guards on Trade once robbed, and open no shop', async () => {
        rememberStallTheft(self(), 'rs:object/2561');
        rememberStallTheft(self(), 'rs:object/2565');
        for (const owner of [npcs.baker, npcs.silver]) {
            const { shop, overhead } = await tradeWith(owner);
            expect(overhead).toEqual(["You're the one who stole something from me!", 'Guards guards!']);
            expect(shop).toBeNull();
        }
    });
});
