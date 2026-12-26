import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { filter, take } from 'rxjs';
import { inWaitingRoom } from './pit-places';

/**
 * The viewing orb in the Fight Pit's waiting room: "you can use the viewing orbs to see into the pits and move around between orbs to
 * watch the action" (Jagex's manual, article 1990). The 435 cache tells how: its panel (374) has five views, with a varbit for the one
 * chosen (1050); the pit has five boulders (9392), at the very places the buttons name, each walled in on its four sides by walls one
 * does not see (10642); and there is a rock to look like (NPC 2626, tzhaar_morph_rock to Jagex) and a varbit for it (996,
 * tzhaar_morphed). So one sits in one of the boulders, a rock, and looks about.
 *
 * UNVERIFIED (TZ-14): that the first view is the centre, and that no sequence or sound goes with it. A film of the orb would settle it.
 */
const PANEL = 374;
const STOP = 5;
const VIEW_VARBIT = 1050;
const MORPHED_VARBIT = 996;
const ROCK = 2626;

/** The views by their buttons, in the order of the varbit, from 1: the centre, north-west, north-east, south-east and south-west. */
const VIEWS = [
    { button: 11, at: new Position(2398, 5150, 0) },
    { button: 12, at: new Position(2384, 5157, 0) },
    { button: 13, at: new Position(2409, 5158, 0) },
    { button: 14, at: new Position(2411, 5137, 0) },
    { button: 15, at: new Position(2388, 5138, 0) },
];
export const ORB_PANEL = { widgetId: PANEL, stop: STOP, views: VIEWS.map(({ button }) => button) };

/** Those looking, and how each is brought back. */
const viewers = new Map<Player, () => void>();

export const isViewing = (player: Player): boolean => viewers.has(player);
export const viewersNow = (): Player[] => [...viewers.keys()];

export const lookFrom = (player: Player, button: number): void => {
    const view = VIEWS.findIndex(({ button: its }) => its === button);
    if (view >= 0 && isViewing(player)) {
        setVarbit(player, VIEW_VARBIT, view + 1);
        player.teleport(VIEWS[view].at.copy());
    }
};

/** Has the client show nobody looking: it keeps what it was last told of it, over a new login too, if the server went down meanwhile. */
export const showNoView = (player: Player): void => {
    setVarbit(player, VIEW_VARBIT, 0);
    setVarbit(player, MORPHED_VARBIT, 0);
};

/** Brings a viewer back to where they stood; nothing for anybody else. */
export const stopViewing = (player: Player): void => viewers.get(player)?.();

export const lookIntoOrb = (player: Player): void => {
    if (isViewing(player) || !inWaitingRoom(player)) {
        return;
    }
    const stood = player.position.copy();
    player.awayFrom = stood.copy();
    player.interfaceState.openWidget(PANEL, { slot: 'tabarea' });
    const closed = player.interfaceState.closed
        .pipe(
            filter(({ widget }) => widget?.widgetId === PANEL),
            take(1),
        )
        .subscribe(() => stopViewing(player));
    const stopListening = player.onLogout(() => stopViewing(player));
    viewers.set(player, () => {
        viewers.delete(player);
        closed.unsubscribe();
        stopListening();
        if (player.interfaceState.widgetOpen('tabarea', PANEL)) {
            player.interfaceState.closeAllSlots();
        }
        showNoView(player);
        player.transformInto(null);
        player.awayFrom = null;
        player.teleport(stood);
    });
    player.interaction.cancel();
    player.walkingQueue.clear();
    player.transformInto(ROCK);
    setVarbit(player, MORPHED_VARBIT, 1);
    lookFrom(player, VIEWS[0].button);
};

// A rock is nobody's prey
setHuntRule('tzhaar-viewing-orb', (_, player) => !isViewing(player));
