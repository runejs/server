import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { tellWidgetFaults, watchWidgets, widgetFaults } from './widget-faults';

jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }), serverConfig: {} };
});
jest.mock('@engine/config/config-handler', () => ({ xteaRegions: {}, widgets: {} }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

/** Told to a player's packets, and to nobody: what is sent stops at the queue. */
describe('what an interface’s child is told, held against the 435’s own interfaces', () => {
    const packets = Object.assign(Object.create(OutboundPacketHandler.prototype), { queue: () => undefined }) as OutboundPacketHandler;
    const pack = { size: 28, items: Array(28).fill(null) } as never;

    beforeEach(watchWidgets);

    it.each([
        ['the pack', 149, 0],
        ['the pack beside the bank', 266, 0],
        ['the pack beside a shop', 301, 0],
        ['the pack beside a trade', 336, 0],
        ['the bank', 12, 89],
        ['a shop', 300, 75],
        ['a puzzle box', 363, 1],
        ["a trade's second screen, in words", 334, 98],
        ["a duel's second screen, in words", 106, 90],
    ])('finds the items of %s where the server puts them', (_, widgetId, containerId) => {
        packets.sendUpdateAllWidgetItems({ widgetId, containerId }, pack);
        expect(widgetFaults()).toEqual([]);
    });

    it('takes a layer that is hidden, words for a text and a picture for a model as they are', () => {
        packets.toggleWidgetVisibility(438, 97, true);
        packets.updateWidgetString(438, 99, 'words');
        packets.setItemOnWidget(438, 95, 1, 100);
        expect(widgetFaults()).toEqual([]);
    });

    it('names a text told to hide, a picture given to a text, and a child that is not there, each once', () => {
        packets.toggleWidgetVisibility(446, 67, true);
        packets.toggleWidgetVisibility(446, 67, false);
        packets.setItemOnWidget(438, 150, 1, 100);
        packets.updateWidgetString(275, 200, 'words');
        packets.sendUpdateAllWidgetItems({ widgetId: 149, containerId: 1 }, pack);
        expect(widgetFaults()).toEqual([
            'toggleWidgetVisibility for 446:67, of type 4',
            'setItemOnWidget for 438:150, of type 4',
            'updateWidgetString for 275:200, which is not there',
            'sendUpdateAllWidgetItems for 149:1, which is not there',
        ]);
    });

    describe("at a scene's end", () => {
        const { RUNEJS_WIDGET_FAULTS: before } = process.env;
        const written = jest.spyOn(process.stdout, 'write');

        beforeEach(() => {
            delete process.env.RUNEJS_WIDGET_FAULTS;
            written.mockImplementation(() => true);
        });

        afterAll(() => {
            written.mockRestore();
            if (before !== undefined) {
                process.env.RUNEJS_WIDGET_FAULTS = before;
            }
        });

        it('are written on one line, and fail nothing where only that is asked for', () => {
            process.env.RUNEJS_WIDGET_FAULTS = 'line';
            packets.toggleWidgetVisibility(446, 67, true);
            packets.setItemOnWidget(438, 150, 1, 100);
            tellWidgetFaults();
            expect(written.mock.calls).toEqual([
                ['WIDGET FAULT: toggleWidgetVisibility for 446:67, of type 4; setItemOnWidget for 438:150, of type 4\n'],
            ]);
        });

        it('fail the scene, which says who told what, and are written all the same', () => {
            packets.toggleWidgetVisibility(446, 67, true);
            expect(tellWidgetFaults).toThrow(
                /toggleWidgetVisibility for 446:67, of type 4; told by src\/harness\/util\/widget-faults\.test\.ts:\d+/,
            );
            expect(written).toHaveBeenCalledWith('WIDGET FAULT: toggleWidgetVisibility for 446:67, of type 4\n');
        });

        it('say nothing where there are none', () => {
            tellWidgetFaults();
            expect(written).not.toHaveBeenCalled();
        });
    });
});
