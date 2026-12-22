import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Taverley's, Burthorpe's, the Shantay Pass's and the Duel Arena's folk talk as their sources have them (review
 * npc-talk-coverage.md), where they had nothing to say.
 */
describe('Taverley, Burthorpe, Shantay Pass and Duel Arena talk', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[]): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    const SPAWNS: [string, string, number, number][] = [
        ['gaius', 'rs:gaius', 3219, 3220],
        ['jatix', 'rs:jatix', 3225, 3220],
        ['helemos', 'rs:helemos', 3219, 3216],
        ['shantayGuard', 'rs:shantay_guard', 3225, 3216],
        ['spectator', 'rs:ima', 3220, 3222],
        ['zahwa', 'rs:zahwa', 3224, 3222],
        ['hamid', 'rs:hamid', 3220, 3214],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 79 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Gaius and Jatix open their shops at once', async () => {
        expect((await talkTo(npcs.gaius, ["Let's trade."])).shop).toBe(true);
        expect((await talkTo(npcs.jatix, ['What are you selling?'])).shop).toBe(true);
    });

    it("has Helemos tell of the Heroes' Guild", async () => {
        const { said } = await talkTo(npcs.helemos, ['So what can I do here?']);
        expect(said).toContain('there are all sorts of things to keep our guild members entertained!');
    });

    it('has a Shantay Pass guard send the player to Shantay', async () => {
        const { said } = await talkTo(npcs.shantayGuard, []);
        expect(said).toContain("Go talk to Shantay. I'm on duty and I don't have time to talk to the likes of you!");
        expect(said).toContain('The guard seems quite bad tempered');
    });

    it("has the Duel Arena's spectator, Zahwa and Hamid answer", async () => {
        expect((await talkTo(npcs.spectator, [])).said).toContain('Hi!');
        expect((await talkTo(npcs.zahwa, [])).said).toMatch(/Hi!|Are you alright\?/);
        const { said } = await talkTo(npcs.hamid, ['Which monastery do you come from?']);
        expect(said).toContain('I belong to the monastery north of Falador.');
    });
});
