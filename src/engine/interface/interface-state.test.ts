import type { Player } from '@engine/world/actor/player/player';
import { InterfaceState } from './interface-state';

/** The client has one place for an overlay on the game view, shared by the places that have one and by fades. */
describe('the overlay on the game view', () => {
    const RUN_COUNT = 24;
    const LEVEL = 381;
    const BLACK = 317;
    const FADE = 120;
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

    it('is filled before it is shown, and shown again when it is there already: its animation starts afresh', () => {
        state.openScreenOverlayWidget(LEVEL);
        const filled: number[][] = [];
        const first = state.coverScreen(FADE, () => filled.push([...sent]));
        const second = state.coverScreen(FADE, () => filled.push([...sent]));
        expect(filled).toEqual([[LEVEL], [LEVEL, FADE]]);
        expect(sent).toEqual([LEVEL, FADE, FADE]);
        expect([state.isCoveredBy(first), state.isCoveredBy(second)]).toEqual([false, true]);
        state.uncoverScreen();
        expect(sent).toEqual([LEVEL, FADE, FADE, LEVEL]);
        expect(state.isCoveredBy(second)).toBe(false);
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
