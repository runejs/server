import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Lumbridge's and Varrock's shopkeepers talk as the sources have them (review npc-talk-coverage.md), where they said
 * "not interested in talking": Bob, the Lumbridge general store, Horvik, Lowe, the Tea Seller and the Varrock sword
 * shop. Each from the OSRS transcript the plugin names, with Lost City 377's moods.
 */
describe('Lumbridge and Varrock shopkeepers talk', () => {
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

    beforeAll(async () => {
        scene = await Scene.create({ seed: 70 });
        npcs.bob = await scene.spawnNpc('rs:lumbridge_bob', { x: 3219, y: 3220 }, 'EAST');
        npcs.store = await scene.spawnNpc('rs:lumbridge_shop_keeper', { x: 3225, y: 3220 }, 'WEST');
        npcs.horvik = await scene.spawnNpc('rs:varrock_horvic', { x: 3219, y: 3216 }, 'EAST');
        npcs.lowe = await scene.spawnNpc('rs:lowe', { x: 3225, y: 3216 }, 'WEST');
        npcs.tea = await scene.spawnNpc('rs:tea_seller', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.swords = await scene.spawnNpc('rs:shop_assistant:552', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Bob offer his three choices with no greeting, and tell a quest-seeker to get his own', async () => {
        const { said } = await talkTo(npcs.bob, ['Give me a quest!']);
        expect(said).toContain('Get yer own!');
        expect(said).not.toContain('Hello. How can I help you?');
    });

    it('has Bob open his axe shop after telling what he sells', async () => {
        const { said, shop } = await talkTo(npcs.bob, ['Have you anything to sell?']);
        expect(said).toContain('Yes! I buy and sell axes! Take your pick (or axe)!');
        expect(shop).toBe(true);
    });

    it('has the Lumbridge general store open at once on "Yes please. What are you selling?"', async () => {
        const { said, shop } = await talkTo(npcs.store, ['Yes please. What are you selling?']);
        expect(said).toContain('Can I help you at all?');
        expect(said).not.toContain('Take a look.');
        expect(shop).toBe(true);
    });

    it('has Horvik answer a looker', async () => {
        const { said } = await talkTo(npcs.horvik, ["No thanks. I'm just looking around."]);
        expect(said).toContain("Well, come and see me if you're ever in need of armour!");
    });

    it('has Lowe call a melee fighter a philistine', async () => {
        const { said } = await talkTo(npcs.lowe, ['No, I prefer to bash things close up.']);
        expect(said).toContain("Welcome to Lowe's Archery Emporium. Do you want to see my wares?");
        expect(said).toContain('Humph, philistine.');
    });

    it('has the Tea Seller tell what he sells', async () => {
        const { said } = await talkTo(npcs.tea, ['What are you selling?']);
        expect(said).toContain('Only the most delicious infusion of the leaves of the tea plant.');
    });

    it("has the sword shop's assistant answer a no", async () => {
        const { said } = await talkTo(npcs.swords, ["No, I'm okay for swords right now."]);
        expect(said).toContain('Come back if you need any.');
    });
});
