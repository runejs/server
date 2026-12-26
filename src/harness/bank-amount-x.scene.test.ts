import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { MAX_STACK } from '@engine/world/actor/player/item-amount';
import type { Item } from '@engine/world/items/item';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { openDepositBoxInterface } from '@plugins/objects/bank/deposit-box.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

type Panel = { widgetId: number; containerId: number };

/** The amounts of the bank's and the deposit box's right-click menus, picked and typed as a player does it. */
describe('Deposit X and Withdraw X', () => {
    const COINS = gameId('rs:coins');
    const LOGS = gameId('rs:logs');
    const WORN_HELM = gameId('rs:dharoks_helm');
    const { bank } = widgets;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    const amountOf = (items: (Item | null)[], id: number): number =>
        items.reduce((sum, item) => sum + (item?.itemId === id ? item.amount : 0), 0);
    const held = (id: number): [number, number] => [amountOf(self().inventory.items, id), amountOf(self().bank.items, id)];
    const told = async (): Promise<string[]> => (await player.look(0)).chat.map(line => line.text);

    /** Picks an option of the first item in a panel. */
    const choose = async ({ widgetId, containerId }: Panel, option: string): Promise<void> => {
        const { widgets: shown } = await player.interfaces();
        const panel = Object.values(shown)
            .flat()
            .find(widget => widget?.id === (widgetId << 16) + containerId)!;
        await player.menuPick(panel.x + 16, panel.y + 16, option);
        await time.advance(2);
    };
    const type = async (amount: number): Promise<void> => {
        await player.say(String(amount));
        await time.advance(2);
    };

    const start = async (inventory: Item[], banked: Item[]): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().bank.clear();
        inventory.forEach(item => self().inventory.add(item));
        banked.forEach(item => self().bank.addStacking(item));
        await time.advance(2);
    };
    const openBank = async (): Promise<void> => {
        openBankInterface({ player: self() } as Parameters<typeof openBankInterface>[0]);
        await time.advance(3);
    };
    const openBox = async (): Promise<void> => {
        openDepositBoxInterface({ player: self() } as Parameters<typeof openDepositBoxInterface>[0]);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 107 });
        scene.placePlayer({ at: { x: 3012, y: 3356 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('move as many as typed, and no more than there are', async () => {
        await start([{ itemId: COINS, amount: 500 }], [{ itemId: LOGS, amount: 40 }]);
        await openBank();
        await choose(bank.tabWidget, 'Deposit X');
        expect(held(COINS)).toEqual([500, 0]);
        await type(123);
        expect(held(COINS)).toEqual([377, 123]);
        await choose(bank.screenWidget, 'Withdraw X');
        await type(7);
        expect(held(LOGS)).toEqual([7, 33]);
        await choose(bank.tabWidget, 'Deposit X');
        await type(9999);
        expect(held(COINS)).toEqual([0, 500]);
        expect(await told()).not.toContain('Nothing interesting happens.');
    });

    it('count one typed amount once, however often X was chosen', async () => {
        await start([{ itemId: COINS, amount: 500 }], []);
        await openBank();
        await choose(bank.tabWidget, 'Deposit X');
        await choose(bank.tabWidget, 'Deposit X');
        await type(100);
        expect(held(COINS)).toEqual([400, 100]);
    });

    it('withdraw what fits, and say what 2006 said about the rest', async () => {
        const heard = async (option: string): Promise<string[]> => {
            const said = jest.spyOn(self(), 'sendMessage');
            await choose(bank.screenWidget, option);
            const lines = said.mock.calls.map(([line]) => String(line));
            said.mockRestore();
            return lines;
        };
        await start([{ itemId: COINS, amount: 1 }], [{ itemId: LOGS, amount: 40 }]);
        await openBank();
        expect(await heard('Withdraw 5')).toEqual([]);
        expect(await heard('Withdraw All')).toEqual(["You don't have enough inventory space to withdraw that many."]);
        expect(held(LOGS)).toEqual([27, 13]);
        expect(await heard('Withdraw 1')).toEqual(["You don't have enough inventory space."]);
        expect(held(LOGS)).toEqual([27, 13]);

        await start([{ itemId: COINS, amount: MAX_STACK - 10 }], [{ itemId: COINS, amount: 500 }]);
        await openBank();
        expect(await heard('Withdraw All')).toEqual(["You're not going to be able to carry all that!"]);
        expect(held(COINS)).toEqual([MAX_STACK, 490]);
    });

    /** What the client has in the place of the side tabs, and in the tab chosen. */
    const side = async (tab: number): Promise<[number | null, number | null]> => {
        // The client has no tab to open where the server has put nothing
        const opens = await player.openTab(tab).then(
            () => true,
            () => false,
        );
        await time.advance(1);
        const shown = opens ? ((await player.interfaces()).widgets.tabArea ?? []).filter(({ visible }) => visible) : [];
        return [(await player.look(0)).interfaces.tabArea, shown.length ? shown[0].id >> 16 : null];
    };

    it('leave the pack and what is worn out of the side tabs while the deposit box is open', async () => {
        const PACK = 3;
        const WORN = 4;
        await start([{ itemId: COINS, amount: 500 }], []);
        await openBox();
        expect([await side(PACK), await side(WORN)]).toEqual([
            [null, null],
            [null, null],
        ]);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        expect([await side(PACK), await side(WORN)]).toEqual([
            [null, widgets.inventory.widgetId],
            [null, widgets.equipment.widgetId],
        ]);
        expect((await player.look(0)).inventory.map(({ id, amount }) => [id, amount])).toEqual([[COINS, 500]]);
    });

    it('work in the deposit box', async () => {
        await start([{ itemId: COINS, amount: 500 }], []);
        await openBox();
        await choose(bank.depositBoxWidget, 'Deposit X');
        await type(60);
        expect(held(COINS)).toEqual([440, 60]);
        await choose(bank.depositBoxWidget, 'Deposit All');
        expect(held(COINS)).toEqual([0, 500]);
    });

    it('a worn Barrows piece keeps its wear through the deposit box', async () => {
        await start([{ itemId: WORN_HELM, amount: 1, data: { durability: 520 } }], []);
        await openBox();
        await choose(bank.depositBoxWidget, 'Deposit 1');
        expect(self().bank.items.filter(Boolean)).toEqual([{ itemId: WORN_HELM, amount: 1, data: { durability: 520 } }]);
    });
});
