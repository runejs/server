import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Al Kharid's traders talk as their sources have them (review npc-talk-coverage.md), where they said "not interested
 * in talking": Louie Legs, Ranael and the silk trader, whose silk is 3 gp or 2 after a haggle.
 */
describe("Al Kharid's traders talk", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(findItem('rs:coins')!.gameId);
    const silk = () => self().inventory.amount(findItem('rs:silk')!.gameId);

    const talkTo = async (npc: Npc, choices: string[]): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        npcs.louie = await scene.spawnNpc('rs:alkharid_louie', { x: 3219, y: 3220 }, 'EAST');
        npcs.ranael = await scene.spawnNpc('rs:alkharid_ranael', { x: 3225, y: 3220 }, 'WEST');
        npcs.silk = await scene.spawnNpc('rs:silk_trader', { x: 3220, y: 3222 }, 'SOUTH');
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

    it('has Louie Legs say what he sells and open his shop', async () => {
        const { said, shop } = await talkTo(npcs.louie, ['What have you got?']);
        expect(said).toContain('I provide items to help you keep your legs!');
        expect(shop).toBe(true);
    });

    it('has Ranael open her shop at once on "Yes please."', async () => {
        const { said, shop } = await talkTo(npcs.ranael, ['Yes please.']);
        expect(said).toContain('Designed especially for ladies who like to fight.');
        expect(shop).toBe(true);
    });

    it('sells a silk for 2 gp after a haggle', async () => {
        const { said } = await talkTo(npcs.silk, ['How much are they?', "No. That's too much for me.", '2 gp sounds good.']);
        expect(said).toContain("2 gp and that's as low as I'll go.");
        expect(said).toContain('You buy some silk for 2 gp.');
        expect(coins()).toBe(8);
        expect(silk()).toBe(1);
    });
});
