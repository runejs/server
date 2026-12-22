import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The skill masters sell their capes as in October 2006, without OSRS's later perk talk (research NS-31, NS-32): the
 * head chef and Hickton sell a 99 their cape and hood for 99,000 coins, trimmed for a player with a second 99, and the
 * head chef hands a cape owner another hood; the Ranging Guild's armour salesman talks about his cape.
 */
describe('skillcape sellers', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(findItem(key)!.gameId);

    const talkTo = async (npc: Npc, choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 160);
        await time.advance(2);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 82 });
        npcs.chef = await scene.spawnNpc('rs:head_chef', { x: 3219, y: 3220 }, 'EAST');
        npcs.hickton = await scene.spawnNpc('rs:hickton', { x: 3225, y: 3220 }, 'WEST');
        npcs.salesman = await scene.spawnNpc('rs:armour_salesman', { x: 3219, y: 3216 }, 'EAST');
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99, cooking: 99, fletching: 99 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 200_000 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the head chef sell a master chef the trimmed cape and its hood, without the no-burn talk', async () => {
        const said = await talkTo(npcs.chef, ['Yes please.', 'Sure.']);
        expect(said).toContain('Most certainly, just as soon as you give me 99000 gold coins.');
        expect(said).not.toContain('burn');
        expect(held('rs:cooking_cape_t')).toBe(1);
        expect(held('rs:cooking_hood')).toBe(1);
        expect(held('rs:coins')).toBe(101_000);
    });

    it('has the head chef hand a cape owner another hood', async () => {
        await talkTo(npcs.chef, ['Yes please.', 'Hood']);
        expect(held('rs:cooking_hood')).toBe(2);
    });

    it('has Hickton sell a 99 fletcher the cape', async () => {
        const said = await talkTo(npcs.hickton, ['Can I buy a Skillcape of Fletching?', 'Yes, here you go.']);
        expect(said).toContain('There you go! Enjoy.');
        expect(held('rs:fletching_cape_t')).toBe(1);
        expect(held('rs:fletching_hood')).toBe(1);
        expect(held('rs:coins')).toBe(2_000);
    });

    it('has the armour salesman talk about his cape without its perk', async () => {
        const said = await talkTo(npcs.salesman, ['Can you tell me about your cape?', "I've seen enough, thanks."]);
        expect(said).toContain('Certainly! Skillcapes are a symbol of achievement.');
        expect(said).not.toContain('Ava');
        expect(said).toContain('Very good, adventurer.');
    });
});
