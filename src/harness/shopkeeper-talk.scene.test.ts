import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Shopkeepers of the free towns, mines and the Wilderness speak and open their shops, and Wyson sells woad leaves. */
describe('shopkeepers who said nothing', () => {
    const KEEPERS = [
        'rs:wayne',
        'rs:zeke',
        'rs:valaine',
        'rs:scavvo',
        'rs:drogo_dwarf',
        'rs:nurmof',
        'rs:fat_tony',
        'rs:noterazzo',
        'rs:wyson_the_gardener',
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(key);

    /** Speaks to an NPC and gives the answers named; whether a shop is open at the end. */
    const talkTo = async (key: string, choices: string[]): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(14)).entities.find(entity => entity.type === 'npc' && entity.index === npcs[key].worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 112 });
        for (const [i, key] of KEEPERS.entries()) {
            npcs[key] = await scene.spawnNpc(key, { x: 3219 + (i % 3) * 3, y: 3215 + Math.floor(i / 3) * 3 }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3221, y: 3219 }, inventory: [{ itemId: gameId('rs:coins'), amount: 40 }] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:wayne', ['Yes please.'], 'Do you wanna buy or sell some chain mail?'],
        ['rs:zeke', ['Do you want to trade?'], 'I deal in scimitars.'],
        ['rs:zeke', ['Could you sell me a dragon scimitar?', 'Yes please, Zeke.'], "you'll be a monkey's uncle"],
        ['rs:valaine', ['Yes please.'], "Want to have a look at what we're selling today?"],
        ['rs:scavvo', ["Let's have a look then."], "D'ya wanna buy some exciting new toys?"],
        ['rs:drogo_dwarf', ['Do you want to trade?'], 'welcome to my Mining shop, friend!'],
        ['rs:nurmof', ['Yes, please.'], 'Greetings and welcome to my pickaxe shop.'],
        ['rs:fat_tony', ['What are you busy doing?', 'Can I have some pizza too?', 'Yes, Okay.'], 'I guess I could sell you some'],
        ['rs:noterazzo', ['Yes please.'], "I'll give the best deals you can find."],
    ])('has %s open the shop on %j', async (key, choices, line) => {
        const { said, shop } = await talkTo(key, choices);
        expect(said).toContain(line);
        expect(shop).toBe(true);
    });

    it.each([
        ['rs:wayne', 'No thanks.', 'No thanks.'],
        ['rs:zeke', 'Nice cloak.', 'Thank you.'],
        ['rs:scavvo', 'Why do you sell most rune armour but not platebodies?', 'You should talk to the Guildmaster downstairs'],
        ['rs:drogo_dwarf', 'Hello, shorty.', "I may be short, but at least I've got manners."],
        ['rs:nurmof', 'Are your pickaxes better than other pickaxes, then?', 'made of higher grade metal'],
        ['rs:noterazzo', 'How can you afford to give such good deals?', "taxmen don't visit my store."],
    ])('has %s answer "%s" with no shop', async (key, choice, line) => {
        const { said, shop } = await talkTo(key, [choice]);
        expect(said).toContain(line);
        expect(shop).toBe(false);
    });

    it('has Wyson sell woad leaves for a fair price, and none for less or on credit', async () => {
        const NEED = 'Yes please, I need woad leaves.';
        expect((await talkTo('rs:wyson_the_gardener', [NEED, 'How about 10 coins?'])).said).toContain("that's far too little.");
        expect([held('rs:coins'), held('rs:woad_leaf')]).toEqual([40, 0]);
        await talkTo('rs:wyson_the_gardener', [NEED, 'How about 20 coins?']);
        expect([held('rs:coins'), held('rs:woad_leaf')]).toEqual([20, 2]);
        await talkTo('rs:wyson_the_gardener', [NEED, 'How about 15 coins?']);
        expect([held('rs:coins'), held('rs:woad_leaf')]).toEqual([5, 3]);
        expect((await talkTo('rs:wyson_the_gardener', [NEED, 'How about 15 coins?'])).said).toContain("I don't have enough coins");
        expect([held('rs:coins'), held('rs:woad_leaf')]).toEqual([5, 3]);
    });
});
