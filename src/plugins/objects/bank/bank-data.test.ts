jest.mock('@engine/config/config-handler', () => ({
    findItem: (id: number) => ({ gameId: id, stackable: false, bankNoteId: undefined }),
    widgets: {
        bank: {
            screenWidget: { widgetId: 12 },
            tabWidget: { widgetId: 266 },
            pinKeypadWidget: { widgetId: 13 },
            pinSettingsWidget: { widgetId: 14 },
        },
        inventory: { widgetId: 149 },
    },
}));

import { PASS } from '@engine/action/hook/action-hook';
import { ItemContainer } from '@engine/world/items/item-container';
import { depositItem, withdrawItem } from './bank.plugin';

/** A Barrows piece's points in the bank: the clicked stack moves as itself, never merged with another's points. */
describe('banking items that carry data', () => {
    const HELM = 4881;
    const player = () => {
        const messages: string[] = [];
        return {
            messages,
            inventory: new ItemContainer(28),
            bank: new ItemContainer(352),
            settings: { bankWithdrawNoteMode: 0 },
            interfaceState: { findWidget: () => true },
            hasItemInInventory: () => true,
            hasItemInBank: () => true,
            sendMessage: (text: string) => messages.push(text),
            outgoingPackets: { sendUpdateAllWidgetItems: () => undefined },
        };
    };
    const action = (who: ReturnType<typeof player>, option: string, itemSlot: number) =>
        ({ player: who, itemId: HELM, itemSlot, option, itemDetails: { stackable: false } }) as never;

    it('deposits the clicked piece with its points, apart from one with other points', () => {
        const who = player();
        who.inventory.add({ itemId: HELM, amount: 1, data: { durability: 701 } });
        who.inventory.add({ itemId: HELM, amount: 1, data: { durability: 520 } });
        depositItem(action(who, 'deposit-1', 1));
        expect(who.bank.items.filter(Boolean)).toEqual([{ itemId: HELM, amount: 1, data: { durability: 520 } }]);
        expect(who.inventory.items.filter(Boolean)).toEqual([{ itemId: HELM, amount: 1, data: { durability: 701 } }]);
        depositItem(action(who, 'deposit-all', 0));
        expect(who.bank.items.filter(Boolean)).toEqual([
            { itemId: HELM, amount: 1, data: { durability: 520 } },
            { itemId: HELM, amount: 1, data: { durability: 701 } },
        ]);
    });

    it('does not make a used one new by taking it for the new one behind it', () => {
        const who = player();
        const [used, fresh] = [
            { itemId: HELM, amount: 1, data: { charges: 1 } },
            { itemId: HELM, amount: 1 },
        ];
        who.inventory.add(used);
        who.inventory.add(fresh);
        depositItem(action(who, 'deposit-1', 1));
        expect(who.inventory.items.filter(Boolean)).toEqual([used]);
        expect(who.bank.items.filter(Boolean)).toEqual([fresh]);
        // The used one first in the bank, too
        who.bank.setAll([used, fresh]);
        who.inventory.clear();
        withdrawItem(action(who, 'withdraw-1', 1));
        expect(who.inventory.items.filter(Boolean)).toEqual([fresh]);
        expect(who.bank.items.filter(Boolean)).toEqual([used]);
    });

    it('leaves a deposit to others while the bank is not open, for the pack beside it is the one beside the Party Drop Chest', () => {
        const who = { ...player(), interfaceState: { findWidget: () => null } };
        who.inventory.add({ itemId: HELM, amount: 1 });
        const details = { player: who, itemId: HELM, itemSlot: 0, option: 'deposit-all', itemDetails: { stackable: false } } as never;
        expect(depositItem(details)).toBe(PASS);
        expect([who.inventory.items.filter(Boolean).length, who.bank.items.filter(Boolean).length]).toEqual([1, 0]);
    });

    it('withdraws the clicked stack with its points, one slot each, never as a note', () => {
        const who = player();
        who.settings.bankWithdrawNoteMode = 1;
        who.bank.addStacking({ itemId: HELM, amount: 2, data: { durability: 520 } });
        who.bank.addStacking({ itemId: HELM, amount: 1, data: { durability: 701 } });
        withdrawItem(action(who, 'withdraw-all', 0));
        expect(who.inventory.items.filter(Boolean)).toEqual([
            { itemId: HELM, amount: 1, data: { durability: 520 } },
            { itemId: HELM, amount: 1, data: { durability: 520 } },
        ]);
        expect(who.bank.items.filter(Boolean)).toEqual([{ itemId: HELM, amount: 1, data: { durability: 701 } }]);
        expect(who.messages).toContain('This item can not be withdrawn as a note.');
    });
});
