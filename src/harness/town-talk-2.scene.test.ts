import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Varrock's and Falador's townsfolk talk as their sources have them (review npc-talk-coverage.md), where they said
 * "not interested in talking": the Dancing Donkey's bartender (a beer for two coins), the east gate's guard, Cassie,
 * Flynn, Herquin and the Mining Guild's dwarf.
 */
describe('Varrock and Falador townsfolk talk', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(findItem('rs:coins')!.gameId);
    const beers = () => self().inventory.amount(findItem('rs:beer')!.gameId);

    const talkTo = async (npc: Npc, choices: string[]): Promise<{ said: string; shop: boolean; chat: string[] }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return {
            said,
            shop: self().interfaceState.screenWidget !== null,
            chat: (await player.look()).chat.map(line => line.text),
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        npcs.bartender = await scene.spawnNpc('rs:bartender:732', { x: 3219, y: 3220 }, 'EAST');
        npcs.guard = await scene.spawnNpc('rs:guard:7', { x: 3225, y: 3220 }, 'WEST');
        npcs.cassie = await scene.spawnNpc('rs:cassie', { x: 3219, y: 3216 }, 'EAST');
        npcs.flynn = await scene.spawnNpc('rs:flynn', { x: 3225, y: 3216 }, 'WEST');
        npcs.herquin = await scene.spawnNpc('rs:herquin', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.dwarf = await scene.spawnNpc('rs:dwarf:382', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99, mining: 45 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 10 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sells a beer at the Dancing Donkey for two coins, with a "Cheers!" each', async () => {
        const { said, chat } = await talkTo(npcs.bartender, ['How much?', 'Yes please!']);
        expect(said).toContain('Two gold pieces a pint. So, what do you say?');
        expect(said).toContain('Cheers!');
        expect(chat).toContain('You buy a pint of beer.');
        expect(coins()).toBe(8);
        expect(beers()).toBe(1);
    });

    it("has the east gate's guard ask not to be disturbed", async () => {
        const { said } = await talkTo(npcs.guard, []);
        expect(said).toContain("Please don't disturb me, I've got to keep any eye out for suspicious individuals.");
    });

    it('has Cassie speak first and open her shop at once', async () => {
        const { said, shop } = await talkTo(npcs.cassie, ['Yes please.']);
        expect(said).toContain('I buy and sell shields, do you want to trade?');
        expect(said).not.toContain('What wares are you selling?');
        expect(shop).toBe(true);
    });

    it('has Flynn open his mace shop at a look', async () => {
        const { shop } = await talkTo(npcs.flynn, ["Well, I'll have a look, at least."]);
        expect(shop).toBe(true);
    });

    it('has Herquin answer a refusal', async () => {
        const { said } = await talkTo(npcs.herquin, ["Sorry I don't want to talk to you actually."]);
        expect(said).toContain('Huh! Charming!');
    });

    it("has the Mining Guild's dwarf turn away a miner under 60, and ask again", async () => {
        const { said } = await talkTo(npcs.dwarf, [
            'What have you got in the guild?',
            'What do you dwarves do with the ore you mine?',
            "No thanks, I'm fine.",
        ]);
        expect(said).toContain('Welcome to the Mining Guild. Can I help you with anything?');
        expect(said).toContain('Sorry, but rules are rules.');
        expect(said).toContain('No, this is only a mining outpost.');
    });
});
