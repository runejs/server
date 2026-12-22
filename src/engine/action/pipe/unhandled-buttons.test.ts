jest.mock('@engine/action/hook/action-hook', () => ({ getActionHooks: () => [] }));
jest.mock('@engine/config/config-handler', () => ({ findItem: () => null }));

import { unhandledActions } from '@engine/action/unhandled';
import buttonPipe from './button.action';
import widgetPipe from './widget-interaction.action';

/** A button nothing answers: 2006 said nothing, so neither do we; the catalogue has it instead. */
describe('a button nothing handles', () => {
    const chatboxMessage = jest.fn();
    const player = {
        username: 'clicker',
        interfaceState: { widgetSlots: {} },
        outgoingPackets: { chatboxMessage },
        sendMessage: chatboxMessage,
    };
    const run = (pipe: unknown, ...args: number[]) => (pipe as [string, (...given: unknown[]) => unknown])[1](player, ...args);

    it('is catalogued and says nothing to the player', () => {
        expect(run(buttonPipe, 261, 5)).toBeNull();
        expect(run(widgetPipe, 14, 148, 2)).toBeNull();
        expect(chatboxMessage).not.toHaveBeenCalled();
        const found = unhandledActions.ranked().map(({ kind, target, option }) => ({ kind, target, option }));
        expect(found).toContainEqual({ kind: 'button', target: '261:5', option: undefined });
        expect(found).toContainEqual({ kind: 'widget_option', target: '14:148', option: '2' });
    });
});
