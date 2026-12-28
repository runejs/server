import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { SkillName } from '@engine/world/actor/skills';
import { objectIds } from '@engine/world/config/object-ids';
import { Position } from '@engine/world/position';
import { handler as buyHandler } from '@plugins/items/shopping/buy-from-shop.plugin';
import { openShop } from '@plugins/items/shopping/shop-trade';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Eleven sellers of skillcapes, of 18 October 2006 (Jagex's manual, 8 November 2006): six in talk, five in their shop, where the
 * cape stands last in the row. Each is visited by a player at 99, who gets cape and hood for 99,000 coins, and at 98, who is not
 * offered them. The words are those on films of 2007 (research/DESERT-GOATS-AND-CAPES-2006.md).
 */
const PRICE = 99_000;
const XP_98 = 11_805_606;
const XP_99 = 13_034_431;

interface TalkSale {
    npc: string;
    skill: SkillName;
    cape: string;
    /** The rows clicked to buy, the first of them the one only a master is offered. */
    buys: string[];
    farewell: string;
    /** What a player at 98 clicks to end the talk. */
    leaves: string[];
}
const IN_TALK: TalkSale[] = [
    {
        npc: 'rs:master_fisher',
        skill: 'fishing',
        cape: 'fishing',
        buys: ['Yes.', 'Yes.'],
        farewell: 'Excellent! Wear that cape with pride my friend.',
        leaves: ['Yes.'],
    },
    {
        npc: 'rs:thurgo',
        skill: 'smithing',
        cape: 'smithing',
        buys: ['Skillcape of Smithing.', "Of course I'll pay you."],
        farewell: 'Excellent! Wear that cape with pride my friend.',
        leaves: [],
    },
    {
        npc: 'rs:surgeon_general_tafani',
        skill: 'hitpoints',
        cape: 'hitpoints',
        buys: ['Can I buy a Skillcape of Hitpoints from you?', "Sure, that's not too expensive for such a magnificent cape."],
        farewell: 'Wear this cape in good health, my friend.',
        leaves: ['Do you come here often?'],
    },
    {
        npc: 'rs:ignatius_vulcan',
        skill: 'firemaking',
        cape: 'firemaking',
        buys: ['Can I buy a Skillcape of Firemaking?', 'Okay, that seems reasonable.'],
        farewell: "I'm sure you'll look hot in that cape.",
        leaves: ["What is that cape you're wearing?"],
    },
    {
        npc: 'rs:cap_n_izzy_no_beard',
        skill: 'agility',
        cape: 'agility',
        buys: ['Is it true you sell Skillcapes of Agility?', 'Certainly, here you go.'],
        farewell: 'Excellent! That cape really does suit you.',
        leaves: ['See you later.'],
    },
    {
        npc: 'rs:dwarf:382',
        skill: 'mining',
        cape: 'mining',
        buys: ['Can I buy a Skillcape of Mining from you?', 'Okay then.'],
        farewell: 'Thanks very much, master miner.',
        leaves: ["No thanks, I'm fine."],
    },
];
const IN_SHOP: { npc: string; skill: SkillName; cape: string }[] = [
    { npc: 'rs:robe_store_owner', skill: 'magic', cape: 'magic' },
    { npc: 'rs:aubury', skill: 'runecrafting', cape: 'runecrafting' },
    { npc: 'rs:armour_salesman', skill: 'ranged', cape: 'ranged' },
    { npc: 'rs:hickton', skill: 'fletching', cape: 'fletching' },
    { npc: 'rs:martin_thwait', skill: 'thieving', cape: 'thieving' },
];

describe('the sellers of skillcapes', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let visited: Npc | null = null;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));

    /** The seller beside the player, who has these skills mastered and this many coins, and nothing else. */
    const meet = async (key: string, skills: Partial<Record<SkillName, number>>, coins: number): Promise<Npc> => {
        self().interfaceState.closeAllSlots();
        if (visited) {
            scene.world.deregisterNpc(visited);
        }
        for (const { skill } of [...IN_TALK, ...IN_SHOP]) {
            // Martin Thwait's shop wants Agility
            const anyway = ['fishing', 'hitpoints', 'agility'].includes(skill) ? XP_98 : 0;
            self().skills.setExp(skill, skills[skill] ?? anyway);
            self().skills.setLevel(skill, self().skills.getLevelForExp(self().skills.get(skill).exp));
        }
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:coins'), amount: coins });
        visited = await scene.world.spawnNpc(key, new Position(3224, 3218, 0), 'WEST', 0, null);
        await time.advance(2);
        return visited;
    };
    const use = async (npc: Npc, option: string) => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    const buyLast = async (amount: 1 | 5) => {
        const shop = openShop(self())!;
        const slot = shop.originalStock.length - 1;
        void buyHandler({
            player: self(),
            itemId: shop.container.items[slot]!.itemId,
            itemSlot: slot,
            option: `buy-${amount}`,
        } as unknown as ItemInteractionAction);
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1899 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(IN_TALK)('$npc sells a player at 99 the $cape cape and hood', async ({ npc, skill, cape, buys, farewell }) => {
        const seller = await meet(npc, { [skill]: XP_99 }, 100_000);
        const jingles = jest.spyOn(self().music, 'jingle');
        await use(seller, 'Talk-to');
        expect(await talkThrough(player, time, buys, 200)).toContain(farewell);
        expect(jingles.mock.calls).toEqual([['rs:jingle_231']]);
        jingles.mockRestore();
        expect([held(`rs:${cape}_cape`), held(`rs:${cape}_cape_t`), held(`rs:${cape}_hood`), held('rs:coins')]).toEqual([
            1,
            0,
            1,
            100_000 - PRICE,
        ]);
    });

    it.each(IN_TALK)('$npc offers none to a player at 98', async ({ npc, skill, cape, buys, leaves }) => {
        const seller = await meet(npc, { [skill]: XP_98 }, 100_000);
        await use(seller, 'Talk-to');
        const said = await talkThrough(player, time, leaves, 200);
        expect(said).not.toContain('99000');
        if (buys[0] !== 'Yes.') {
            expect(said).not.toContain(buys[0]);
        }
        expect([held(`rs:${cape}_cape`), held('rs:coins')]).toEqual([0, 100_000]);
    });

    it('gives the trimmed cape for a second 99, and turns away who lacks the coins or the room', async () => {
        const [, thurgo] = IN_TALK;
        await use(await meet(thurgo.npc, { smithing: XP_99, magic: XP_99 }, PRICE), 'Talk-to');
        await talkThrough(player, time, [...thurgo.buys], 200);
        expect([held('rs:smithing_cape'), held('rs:smithing_cape_t')]).toEqual([0, 1]);

        await use(await meet(thurgo.npc, { smithing: XP_99 }, PRICE - 1), 'Talk-to');
        expect(await talkThrough(player, time, [...thurgo.buys], 200)).toContain('Well, come back and see me when you do.');
        expect(held('rs:coins')).toBe(PRICE - 1);

        const crowded = await meet(thurgo.npc, { smithing: XP_99 }, 200_000);
        while (self().inventory.getOpenSlotCount() > 1) {
            self().giveItem('rs:bones');
        }
        await use(crowded, 'Talk-to');
        expect(await talkThrough(player, time, [...thurgo.buys], 200)).toContain('All Skillcapes come with a free hood.');
        expect(held('rs:coins')).toBe(200_000);
    });

    it('has Ignatius show his fire, which burns out without ashes', async () => {
        const ignatius = await meet('rs:ignatius_vulcan', {}, 1);
        const { x, y } = ignatius.position;
        const fires = async () =>
            (await player.look(10)).entities.filter(
                ({ type, id, at }) => type === 'object' && id === objectIds.fire && at.x === x && at.y === y,
            );
        await use(ignatius, 'Talk-to');
        expect(await talkThrough(player, time, ['Who are you?'], 200)).toContain('Everything must be purified by fire!');
        expect(await fires()).toHaveLength(1);
        await time.advance(100);
        expect(await fires()).toEqual([]);
        expect((await player.look(10)).groundItems).toEqual([]);
    });

    it.each(IN_SHOP)('$npc has the $cape cape last in the shop at 99, and gives its hood along', async ({ npc, skill, cape }) => {
        const seller = await meet(npc, { [skill]: XP_99 }, 200_000);
        await use(seller, 'Trade');
        await time.advance(3);
        const shop = openShop(self())!;
        expect(shop.originalStock.at(-1)?.itemKey).toBe(`rs:${cape}_cape`);
        expect(shop.getBuyFromShopPrice(findItem(`rs:${cape}_cape`)!)).toBe(PRICE);
        await buyLast(5);
        // One in stock, whatever is asked for
        expect([held(`rs:${cape}_cape`), held(`rs:${cape}_hood`), held('rs:coins')]).toEqual([1, 1, 200_000 - PRICE]);
        await time.advance(2);
        expect(shop.container.amount(gameId(`rs:${cape}_cape`))).toBe(1);
    });

    it.each(IN_SHOP)('$npc has the trimmed cape for a second 99, and none at 98', async ({ npc, skill, cape }) => {
        await use(await meet(npc, { [skill]: XP_99, mining: XP_99 }, 1), 'Trade');
        await time.advance(3);
        expect(openShop(self())!.originalStock.at(-1)?.itemKey).toBe(`rs:${cape}_cape_t`);

        await use(await meet(npc, { [skill]: XP_98 }, 1), 'Trade');
        await time.advance(3);
        expect(openShop(self())!.originalStock.some(({ itemKey }) => itemKey.includes('_cape'))).toBe(false);
    });

    it('Hickton says nothing of the cape, and his row for a master has no studded chaps, as filmed in October 2006', async () => {
        const chaps = () => openShop(self())!.originalStock.some(({ itemKey }) => itemKey === 'rs:studded_chaps');
        await use(await meet('rs:hickton', { fletching: XP_99 }, 1), 'Talk-to');
        const said = await talkThrough(player, time, ['Yes please.'], 200);
        expect(said).toContain("Welcome to Hickton's Archery Store. Do you want to see my wares?");
        expect(said.toLowerCase()).not.toContain('skillcape');
        expect(openShop(self())).toMatchObject({ key: 'rs:shop/archeryshop2:cape', name: "Hickton's Archery Emporium." });
        expect(chaps()).toBe(false);

        await use(await meet('rs:hickton', { fletching: XP_98 }, 1), 'Talk-to');
        await talkThrough(player, time, ['Yes please.'], 200);
        expect(chaps()).toBe(true);
    });
});
