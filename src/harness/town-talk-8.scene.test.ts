import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * East and West Ardougne's townsfolk talk as their sources have them (review npc-talk-coverage.md), where they had
 * nothing to say: Aemad and Kortan, the market's stall owners, Zenesha, Horacio, the Flying Horse's bartender, and
 * West Ardougne's children, priest, Carla, mourners and training camp guard.
 */
describe('Ardougne townsfolk talk', () => {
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
        ['aemad', 'rs:aemad', 3219, 3220],
        ['kortan', 'rs:kortan', 3225, 3220],
        ['baker', 'rs:ardougne_baker:0', 3219, 3216],
        ['gem', 'rs:gem_merchant', 3225, 3216],
        ['silver', 'rs:silver_merchant', 3220, 3222],
        ['spice', 'rs:spice_seller', 3224, 3222],
        ['fur', 'rs:fur_trader', 3220, 3214],
        ['zenesha', 'rs:zenesha', 3224, 3214],
        ['horacio', 'rs:horacio', 3218, 3218],
        ['child', 'rs:child:356', 3226, 3218],
        ['carla', 'rs:carla', 3222, 3223],
        ['mourner', 'rs:mourner:348', 3222, 3213],
        ['guard', 'rs:guard:4', 3227, 3220],
        ['priest', 'rs:priest:358', 3218, 3220],
        ['bartender', 'rs:bartender:738', 3217, 3214],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 10 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("has Aemad greet a bold adventurer, and Kortan open Aemad's shop", async () => {
        const { said } = await talkTo(npcs.aemad, ["No, I've come to the wrong place."]);
        expect(said).toContain("Hello you look like a bold adventurer. You've come to the right place for adventurer's equipment.");
        expect(said).toContain('Hmph. Well, perhaps next time you');
        expect((await talkTo(npcs.kortan, ['Oh that sounds interesting.'])).shop).toBe(true);
    });

    it("has the baker greet a man as Monsieur and open his stall's shop", async () => {
        const { said, shop } = await talkTo(npcs.baker, ["Let's see what you have."]);
        expect(said).toContain('Good day Monsieur. Would you like ze nice freshly baked bread?');
        expect(shop).toBe(true);
    });

    it('has the gem, silver, fur and spice sellers offer their stalls', async () => {
        expect((await talkTo(npcs.gem, [])).shop).toBe(true);
        expect((await talkTo(npcs.silver, ['Yes please.'])).shop).toBe(true);
        expect((await talkTo(npcs.fur, ['Yes please.'])).shop).toBe(true);
        const { said } = await talkTo(npcs.spice, ['No thanks.']);
        expect(said).toContain('Are you interested in buying or selling spice?');
    });

    it('has Zenesha open her shop at once', async () => {
        expect((await talkTo(npcs.zenesha, ["I'm interested."])).shop).toBe(true);
    });

    it('has Horacio say who he is', async () => {
        const { said } = await talkTo(npcs.horacio, ['So... who are you?']);
        expect(said).toContain("My name is Horacio Dobson. I'm the gardener to Lord Handelmort.");
    });

    it("has West Ardougne's folk answer", async () => {
        expect((await talkTo(npcs.child, [])).said).toContain("I'm not allowed to speak with strangers.");
        expect((await talkTo(npcs.carla, ['Where did the plague come from?'])).said).toContain("It's down to King Tyras.");
        expect((await talkTo(npcs.mourner, [])).said).toContain('Stand back citizen, do not approach me.');
        expect((await talkTo(npcs.guard, [])).said).toContain('What do you want - leave us be!');
        expect((await talkTo(npcs.priest, [])).said).toContain('I wish there was more I could do for these people.');
    });

    it("has the Flying Horse's bartender sell a beer", async () => {
        await talkTo(npcs.bartender, ["I'll have a beer then."]);
        expect(self().inventory.amount(findItem('rs:beer')!.gameId)).toBe(1);
        expect(self().inventory.amount(findItem('rs:coins')!.gameId)).toBe(8);
    });
});
