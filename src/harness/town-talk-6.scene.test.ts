import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Karamja's and Brimhaven's townsfolk talk as their sources have them (review npc-talk-coverage.md), where they had
 * nothing to say: the pirates, Davon, Jiminua, Zambo, and the Dead Man's Chest's bartender, who sells grog and rum.
 */
describe('Karamja and Brimhaven townsfolk talk', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(findItem(key)!.gameId);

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
        scene = await Scene.create({ seed: 75 });
        npcs.pirate = await scene.spawnNpc('rs:pirate', { x: 3219, y: 3220 }, 'EAST');
        npcs.pirate183 = await scene.spawnNpc('rs:pirate:183', { x: 3225, y: 3220 }, 'WEST');
        npcs.davon = await scene.spawnNpc('rs:davon', { x: 3219, y: 3216 }, 'EAST');
        npcs.jiminua = await scene.spawnNpc('rs:jiminua', { x: 3225, y: 3216 }, 'WEST');
        npcs.zambo = await scene.spawnNpc('rs:zambo', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.bartender = await scene.spawnNpc('rs:bartender:735', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 40 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has both pirates answer a hello', async () => {
        for (const pirate of [npcs.pirate, npcs.pirate183]) {
            const { said } = await talkTo(pirate, []);
            expect(said).toContain('Hello!');
        }
    });

    it('has Davon open his amulet store on the first choice', async () => {
        const { said, shop } = await talkTo(npcs.davon, ['What are you selling?']);
        expect(said).toContain('Pssst! Come here if you want to do some amulet trading.');
        expect(shop).toBe(true);
    });

    it('has Jiminua open the Jungle Store', async () => {
        const { shop } = await talkTo(npcs.jiminua, ['Yes please. What are you selling?']);
        expect(shop).toBe(true);
    });

    it('has Zambo open his shop at once', async () => {
        const { shop } = await talkTo(npcs.zambo, ['Yes please.']);
        expect(shop).toBe(true);
    });

    it("has the Dead Man's Chest's bartender sell grog for 3 coins and rum for 27", async () => {
        await talkTo(npcs.bartender, ['A pint of Grog please.']);
        expect(held('rs:grog')).toBe(1);
        expect(held('rs:coins')).toBe(37);
        await talkTo(npcs.bartender, ['A bottle of rum please.']);
        expect(held('rs:karamjan_rum')).toBe(1);
        expect(held('rs:coins')).toBe(10);
    });

    it('turns down rum for a player with 10 coins, short of its 27', async () => {
        const { said } = await talkTo(npcs.bartender, ['A bottle of rum please.']);
        expect(said).toContain("Oh dear. I don't seem to have enough money.");
        expect(held('rs:karamjan_rum')).toBe(1);
        expect(held('rs:coins')).toBe(10);
    });
});
