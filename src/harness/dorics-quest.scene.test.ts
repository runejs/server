import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Doric's Quest played through the client, the 2006 rework: Doric stops a player smithing on his anvil and asks for
 * materials, a relog, the clay, copper and iron handed over, the reward, and his anvil free to use afterwards.
 */
describe("Doric's Quest", () => {
    const SEED = 71;
    const QUEST = 'rs:dorics_quest';
    const INVENTORY_TAB = 3;
    const IN_DORICS_HOUSE = { x: 2951, y: 3451 };
    const SMITHING_INTERFACE = 312;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const count = (key: string) => server().inventory.findAll(id(key)).length;
    const coins = () =>
        server()
            .inventory.items.filter(item => item?.itemId === id('rs:coins'))
            .reduce((sum, item) => sum + item!.amount, 0);

    const useBarOnAnvil = async (): Promise<string> => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:bronze_bar'))}`, 'Use');
        await time.advance(1);
        const anvil = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.name === 'Anvil')!;
        const row = (await player.menuFor(anvil.ref)).menu.find(each => each.target.includes('Anvil') && each.option.startsWith('Use'))!;
        await player.click(anvil.ref, row.option);
        return talkThrough(player, time, [
            'Sorry, would it be OK if I used your anvils?',
            'Yes, I will get you the materials.',
            "Certainly, I'll be right back!",
        ]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: IN_DORICS_HOUSE, inventory: [id('rs:hammer'), id('rs:bronze_bar')] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('says his whetstone is not to be used unasked, and what he says of it', async () => {
        server().giveItem(id('rs:mithril_2h_sword'));
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:mithril_2h_sword'))}`, 'Use');
        await time.advance(1);
        const whetstone = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === 10641)!;
        const row = (await player.menuFor(whetstone.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(whetstone.ref, row.option);
        expect(await talkThrough(player, time, [])).toContain('You should probably ask before using that.');

        const doric = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.name === 'Doric')!;
        await player.click(doric.ref, 'Talk-to');
        const said = await talkThrough(player, time, [
            'I want to use your whetstone.',
            'No, hitting rocks is for the boring people, sorry.',
        ]);
        expect(said).toContain('The whetstone is for more advanced smithing');
        expect(server().getQuest(QUEST).progress).toBe(0);
    }, 120_000);

    it('stops the player at his anvil, and starts the quest when they offer to help', async () => {
        const said = await useBarOnAnvil();
        expect(said).toContain('Hey, who said you could use that?');
        expect(said).toContain('Could you get me 6 clay, 4 copper ore, and 2 iron ore, please?');
        expect(said).toContain('Take this pickaxe with you just in case you need it.');
        expect(count('rs:bronze_pickaxe')).toBe(1);
        expect(server().getQuest(QUEST).progress).toBe(10);
    }, 120_000);

    it('keeps the quest started over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(server().getQuest(QUEST).progress).toBe(10);
    }, 120_000);

    it('has the 2009 journal listing the materials', async () => {
        const journal = await readJournal(player, time, "Doric's Quest");
        expect(journal.text).toContain('6 Clay.');
        expect(journal.text).toContain('2 Iron Ore.');
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('takes the materials and pays for them', async () => {
        for (const [key, amount] of [
            ['rs:clay', 6],
            ['rs:copper_ore', 4],
            ['rs:iron_ore', 2],
        ] as [string, number][]) {
            for (let i = 0; i < amount; i++) {
                server().giveItem(id(key));
            }
        }
        await time.advance(1);
        const doric = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Doric')!;
        const smith = scene.world.npcList.find(npc => npc?.key === 'rs:doric')!;
        const [handsOver, takes] = [jest.spyOn(server(), 'playAnimation'), jest.spyOn(smith, 'playAnimation')];
        await player.click(doric.ref, 'Talk-to');
        const said = await talkThrough(player, time);
        await time.advance(2);
        expect([handsOver.mock.calls, takes.mock.calls]).toEqual([[[3071]], [[3072]]]);
        expect(said).toContain('I have everything you need!');
        expect(said).toContain('You hand the clay, copper, and iron to Doric.');
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect([count('rs:clay'), count('rs:copper_ore'), count('rs:iron_ore')]).toEqual([0, 0, 0]);
        expect(coins()).toBe(180);
    }, 120_000);

    it('lets the player smith on his anvil afterwards', async () => {
        // The reward's Mining experience brings level-up messages, clicked through first
        server().interfaceState.closeAllSlots();
        await talkThrough(player, time, [], 30);
        await useBarOnAnvil();
        await time.advance(2);
        expect((await player.interfaces()).interfaces.screen).toBe(SMITHING_INTERFACE);
    }, 120_000);
});
