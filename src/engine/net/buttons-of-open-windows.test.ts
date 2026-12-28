import { InterfaceState } from '@engine/interface/interface-state';
import { Player } from '@engine/world/actor/player/player';
import { ByteBuffer } from '@runejs/common';
import buttonClick from './inbound-packets/button-click.packet';
import widgetInteraction from './inbound-packets/widget-interaction.packet';

jest.mock('@engine/world', () => ({ activeWorld: {} }));
jest.mock('@server/game/game-server', () => ({ serverConfig: {} }));
jest.mock('@engine/config/config-handler', () => ({ ...jest.requireActual('@engine/config/config-handler'), xteaRegions: {} }));

const SHOP = 300;
const BOX = 241;
const CHANNEL = 372;
const ORB = 374;
const SPELLBOOK = 192;
const SPELLS_TAB = 6;
const SHIELD = 411;
const CHILD = 7;

describe('what is clicked in a window', () => {
    let state: InterfaceState;
    let player: Player;
    let call: jest.Mock;
    const clicks = (widgetId: number): void => {
        const button = new ByteBuffer(4);
        [widgetId, CHILD].forEach(value => button.put(value, 'short'));
        const option = new ByteBuffer(6);
        [CHILD, widgetId, 0].forEach(value => option.put(value, 'short'));
        for (const [{ opcode, size, handler }, buffer] of [
            [buttonClick, button],
            [widgetInteraction, option],
        ] as const) {
            buffer.readerIndex = 0;
            handler(player, { packetId: opcode, packetSize: size, buffer });
        }
    };
    const answered = (): string[] => {
        const kinds = call.mock.calls.map(([kind]) => kind);
        call.mockClear();
        return kinds;
    };
    const BOTH = ['button', 'widget_interaction'];

    beforeEach(() => {
        call = jest.fn();
        const outgoingPackets = new Proxy({}, { get: () => () => undefined });
        player = Object.create(Player.prototype) as Player;
        const fields = {
            outgoingPackets,
            actionPipeline: { call },
            interrupt: () => undefined,
            sidebarWidgets: new Map(),
            tabsForNow: new Map(),
        };
        for (const [name, value] of Object.entries(fields)) {
            Object.defineProperty(player, name, { value });
        }
        state = new InterfaceState(player);
        Object.defineProperty(player, 'interfaceState', { value: state });
        player.setSidebarWidget(SPELLS_TAB, SPELLBOOK);
    });

    it('is answered while it is open, and not before or after', () => {
        clicks(SHOP);
        expect(answered()).toEqual([]);
        state.openWidget(SHOP, { slot: 'screen' });
        clicks(SHOP);
        expect(answered()).toEqual(BOTH);
        state.closeAllSlots();
        clicks(SHOP);
        expect(answered()).toEqual([]);
    });

    it('is answered in a box over the chat, in what lies under it, over the game view and in a side tab', () => {
        state.openWidget(SHOP, { slot: 'screen' });
        state.openChatOverlayWidget(CHANNEL);
        state.openScreenOverlayWidget(ORB);
        state.openWidget(BOX, { slot: 'chatbox', multi: true });
        for (const widgetId of [SHOP, CHANNEL, ORB, BOX, SPELLBOOK]) {
            clicks(widgetId);
            expect(answered()).toEqual(BOTH);
        }
    });

    it('is answered by what a tab shows for now, and by what it holds once that is back', () => {
        player.showInTabForNow(SPELLS_TAB, SHIELD);
        clicks(SPELLBOOK);
        expect(answered()).toEqual([]);
        clicks(SHIELD);
        expect(answered()).toEqual(BOTH);
        player.showInTabForNow(SPELLS_TAB, null);
        clicks(SHIELD);
        clicks(SPELLBOOK);
        expect(answered()).toEqual([]);
        player.setSidebarWidget(SPELLS_TAB, player.sidebarWidget(SPELLS_TAB));
        clicks(SPELLBOOK);
        expect(answered()).toEqual(BOTH);
    });
});
