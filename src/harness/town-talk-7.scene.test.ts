import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Seers' Village's, the Ranging Guild's, Catherby's and the Party Room's folk talk as their sources have them (review
 * npc-talk-coverage.md), where they had nothing to say.
 */
describe("Seers', Ranging Guild, Catherby and Party Room talk", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(findItem(key)!.gameId);

    const talkTo = async (npc: Npc, choices: string[], maxTicks?: number): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, maxTicks);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 76 });
        npcs.guard = await scene.spawnNpc('rs:guard:678', { x: 3219, y: 3220 }, 'EAST');
        npcs.armour = await scene.spawnNpc('rs:armour_salesman', { x: 3225, y: 3220 }, 'WEST');
        npcs.bows = await scene.spawnNpc('rs:bow_and_arrow_salesman', { x: 3219, y: 3216 }, 'EAST');
        npcs.advisor = await scene.spawnNpc('rs:tower_advisor:686', { x: 3225, y: 3216 }, 'WEST');
        npcs.harry = await scene.spawnNpc('rs:harry', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.arhein = await scene.spawnNpc('rs:arhein', { x: 3224, y: 3222 }, 'SOUTH');
        npcs.bartender = await scene.spawnNpc('rs:bartender:737', { x: 3220, y: 3214 }, 'NORTH');
        npcs.megan = await scene.spawnNpc('rs:megan', { x: 3224, y: 3214 }, 'NORTH');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99, ranged: 55 },
            inventory: [
                { itemId: findItem('rs:coins')!.gameId, amount: 100 },
                { itemId: findItem('rs:fishbowl:6669')!.gameId, amount: 1 },
            ],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("has the Ranging Guild's guard welcome the player", async () => {
        const { said } = await talkTo(npcs.guard, []);
        expect(said).toContain('Greetings, traveller. Enjoy your time at the Ranging Guild.');
    });

    it("has the armour salesman's menus come round again", async () => {
        const { said } = await talkTo(
            npcs.armour,
            [
                'What do you do here?',
                'Tell me about your armours.',
                "What's hard leather?",
                'Enough about armour.',
                'Tell me about your accessories.',
                'Tell me about chaps.',
                'Enough about accessories.',
                "I've seen enough, thanks.",
            ],
            200,
        );
        expect(said).toContain('Hard leather is specially treated using oils and drying methods');
        expect(said).toContain('I can highly recommend these to you for quick archery.');
        expect(said).toContain('Very good, adventurer.');
    });

    it('has the bow and arrow salesman bid a player good day', async () => {
        const { said } = await talkTo(npcs.bows, ['No thanks.']);
        expect(said).toContain('Okay good day to you.');
    });

    it('has a tower advisor send a Ranged 55 player to the east tower', async () => {
        const { said } = await talkTo(npcs.advisor, []);
        expect(said).toContain('practice on the east tower');
    });

    it('has Harry sell a tiny net for a seaweed fishbowl', async () => {
        await talkTo(npcs.harry, ['Can I get a fish for this bowl?', "I'll take it!"]);
        expect(held('rs:tiny_net')).toBe(1);
        expect(held('rs:coins')).toBe(90);
    });

    it('has Arhein talk of his business', async () => {
        const { said } = await talkTo(npcs.arhein, ['Is that your ship?', 'Are you rich then?']);
        expect(said).toContain("I wouldn't say I was the richest of merchants ever");
    });

    it("has the Forester's Arms' bartender sell a meat pie for 16 coins", async () => {
        await talkTo(npcs.bartender, ['What do you have?', "I'll try the meat pie."]);
        expect(held('rs:meat_pie:0')).toBe(1);
        expect(held('rs:coins')).toBe(74);
    });

    it('has Megan dance and sell a beer', async () => {
        const { said } = await talkTo(npcs.megan, ['Can you dance, Megan?']);
        expect(said).toContain('CAN I dance?!!');
        await talkTo(npcs.megan, ['One beer please Megan!']);
        expect(held('rs:beer')).toBe(1);
        expect(held('rs:coins')).toBe(72);
    });
});
