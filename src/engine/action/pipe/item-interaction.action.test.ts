import { actionHookMap } from '@engine/plugins/loader';
import itemPipe from './item-interaction.action';

const PACK = { widgetId: 149, containerId: 0 };
const BANK = { widgetId: 12, containerId: 89 };
jest.mock('@engine/config/config-handler', () => ({
    findItem: () => ({ key: 'rs:mystery_box' }),
    widgets: { inventory: { widgetId: 149, containerId: 0 } },
}));
jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {}, questMap: {} }));
jest.mock('@engine/action/unhandled', () => ({ reportUnhandled: jest.fn(), itemKey: () => '', itemName: () => '' }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

/** A window that a client only says is open has the things of nobody in it. */
describe('a click on a thing in a window', () => {
    const BOX = 6199;
    const player = { quests: [], interfaceState: { widgetSlots: {} }, sendMessage: () => undefined };
    const isAnswered = (hook: object, { widgetId, containerId }: typeof PACK): boolean => {
        actionHookMap.item_interaction = [
            { type: 'item_interaction', itemIds: BOX, options: 'open', handler: () => undefined, ...hook },
        ] as never;
        return itemPipe[1](player, BOX, 0, widgetId, containerId, 'open') !== null;
    };

    it('is for the pack alone where a hook names no window', () => {
        expect([PACK, BANK, { widgetId: 999, containerId: 0 }].map(window => isAnswered({}, window))).toEqual([true, false, false]);
    });

    it('is for the windows that a hook names', () => {
        expect([PACK, BANK].map(window => isAnswered({ widgets: BANK }, window))).toEqual([false, true]);
    });
});
