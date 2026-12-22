import type { Player } from '@engine/world/actor/player/player';
import { InterfaceState } from './interface-state';

/** The client has one place for an overlay on the game view, shared by the places that have one and by fades. */
describe('the overlay on the game view', () => {
    const RUN_COUNT = 24;
    const LEVEL = 381;
    const BLACK = 317;
    let sent: number[];
    let state: InterfaceState;

    beforeEach(() => {
        sent = [];
        state = new InterfaceState({
            outgoingPackets: { showScreenOverlayWidget: (id: number) => sent.push(id) },
        } as unknown as Player);
    });

    it('is shown once, and taken away', () => {
        state.openScreenOverlayWidget(LEVEL);
        state.openScreenOverlayWidget(LEVEL);
        state.closeScreenOverlayWidget(LEVEL);
        state.closeScreenOverlayWidget(LEVEL);
        expect(sent).toEqual([LEVEL, -1]);
    });

    it('is not taken away by the place just left', () => {
        state.openScreenOverlayWidget(RUN_COUNT);
        state.openScreenOverlayWidget(LEVEL);
        state.closeScreenOverlayWidget(RUN_COUNT);
        expect(state.screenOverlayWidget).toBe(LEVEL);
        expect(sent).toEqual([RUN_COUNT, LEVEL]);
    });

    it('is back after a fade', () => {
        state.openScreenOverlayWidget(LEVEL);
        state.coverScreen(BLACK);
        state.uncoverScreen();
        expect(sent).toEqual([LEVEL, BLACK, LEVEL]);
    });

    it('does not break the black when the place changes under it', () => {
        state.coverScreen(BLACK);
        state.openScreenOverlayWidget(LEVEL);
        expect(sent).toEqual([BLACK]);
        state.uncoverScreen();
        expect(sent).toEqual([BLACK, LEVEL]);
        state.coverScreen(BLACK);
        state.closeScreenOverlayWidget(LEVEL);
        state.uncoverScreen();
        expect(sent).toEqual([BLACK, LEVEL, BLACK, -1]);
    });
});
