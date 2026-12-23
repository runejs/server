import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Research's answers to the town-talk review's needs-source questions (npc-talk-coverage.md): the silk merchant buys
 * "fine silk from Al-Kharid", Alfonse knows where the karambwan comes from, Party Pete parties in RuneScape, the Dragon
 * Inn sells cheap beer, the zoo keeper talks of his Cyclops, the pirate guards answer a hello, and the blue gnome child's
 * worm is a king worm.
 */
describe('town talk from research answers', () => {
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
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return said;
    };

    const SPAWNS: [string, string, number, number][] = [
        ['silk', 'rs:silk_merchant', 3219, 3220],
        ['alfonse', 'rs:alfonse_the_waiter', 3225, 3220],
        ['pete', 'rs:party_pete', 3219, 3216],
        ['dragonInn', 'rs:bartender:739', 3225, 3216],
        ['zoo', 'rs:zoo_keeper', 3220, 3222],
        ['guard', 'rs:pirate_guard', 3224, 3222],
        ['blueChild', 'rs:gnome_child:160', 3220, 3214],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99 },
            inventory: [
                { itemId: findItem('rs:coins')!.gameId, amount: 10 },
                { itemId: findItem('rs:silk')!.gameId, amount: 1 },
                { itemId: findItem('rs:silk')!.gameId, amount: 1 },
                { itemId: findItem('rs:silk')!.gameId, amount: 1 },
            ],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the silk merchant buy silk from Al-Kharid, every piece at the price agreed', async () => {
        const said = await talkTo(npcs.silk, ['120 coins.', "I'll give it to you for 60."]);
        expect(said).toContain('Hello. I have some fine silk from Al-Kharid to sell to you.');
        expect(held('rs:silk')).toBe(0);
        expect(held('rs:coins')).toBe(190);
        expect(await talkTo(npcs.silk, [])).toContain('I buy silk. If you get any silk to sell bring it here.');
    });

    it('has Alfonse tell where the karambwan comes from', async () => {
        const said = await talkTo(npcs.alfonse, ['Where do you get your Karambwan from?', 'How does he manage a monopoly?']);
        expect(said).toContain('Would you like to order, sir?');
        expect(said).toContain('nobody else knows how to catch Karambwan');
    });

    it('has Party Pete party in RuneScape', async () => {
        expect(await talkTo(npcs.pete, ["So what's this room for?"])).toContain('How do you have a party in RuneScape?');
    });

    it('has the Dragon Inn sell a cheap beer for 2 coins', async () => {
        const said = await talkTo(npcs.dragonInn, ['One cheap beer please!']);
        expect(said).toContain('Dragon Bitter and Greenman');
        expect(said).toContain('Have a super day!');
        expect(held('rs:beer')).toBe(1);
        expect(held('rs:coins')).toBe(188);
    });

    it('has the zoo keeper talk of his Cyclops', async () => {
        const said = await talkTo(npcs.zoo, ['Where did you get the animals from?']);
        expect(said).toContain('Where on RuneScape did you get that scary looking Cyclops?!');
        expect(said).toContain('Yes he is scary looking!');
    });

    it('has a pirate guard answer a hello', async () => {
        expect(await talkTo(npcs.guard, [])).toContain('Hello!');
    });

    it("gives the blue gnome child's worm as a king worm", async () => {
        for (let tries = 0; tries < 60 && held('rs:king_worm') === 0; tries++) {
            await talkTo(npcs.blueChild, []);
        }
        expect(held('rs:king_worm')).toBe(1);
    });
});
