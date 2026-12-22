import { widgets } from '@engine/config/config-handler';
import { setDarkness } from '@engine/interface/fade';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { type Player, defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { type Arena, openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import {
    CAMERA,
    CANOE_TYPES,
    CanoeSound,
    type CanoeType,
    PADDLE_SOUND_PLAYS,
    RIDE_VARBIT,
    type Ride,
    type Scenery,
    Seq,
    Ticks,
} from './canoes.constants';

/** The side tabs that stay on the ride: friends, ignored players and music. The rest are put away. */
const TABS_THAT_STAY = [widgets.friendsList, widgets.ignoreList, widgets.musicPlayerTab];

/** Puts the tabs away, and returns what puts back the ones the player had (their own spellbook among them). */
const putTabsAway = (player: Player): (() => void) => {
    const away = defaultPlayerTabWidgets().flatMap((_, tab) => {
        const widget = player.sidebarWidget(tab);
        return widget !== null && !TABS_THAT_STAY.includes(widget) ? [{ tab, widget }] : [];
    });
    away.forEach(({ tab }) => player.setSidebarWidget(tab, null));
    return () => away.forEach(({ tab, widget }) => player.setSidebarWidget(tab, widget));
};

/** Brings a piece of scenery in at its tick, slides it past the boat and takes it away. */
const drift = async ({ instance }: Arena, { npc: id, from, enters, steps, leaves }: Scenery): Promise<void> => {
    await schedule(enters);
    // Its first step falls on the tick it comes into view: so it is put a tile short
    const npc = await activeWorld.spawnNpc(id, new Position(from.x, from.y - 1, 0), 'SOUTH', 0, instance, { respawn: false });
    const queue = npc.walkingQueue;
    queue.clear();
    queue.valid = true;
    // The far bank is not to be walked on
    queue.forced = true;
    for (let step = 0; step <= steps; step++) {
        queue.add(from.x, from.y + step);
    }
    await schedule(leaves - enters);
    if (npc.exists) {
        npc.despawn();
    }
};

/**
 * The trip, from choosing where to go to the landing: the view darkens, and the player paddles their own canoe past the
 * banks in a copy of the river of their own, with the map black and most tabs put away. Returns whether they arrived, which
 * a player who logs out on the way does not: they are saved where they set off.
 */
export const ride = async (player: Player, { seat, scenery }: Ride, type: CanoeType, landing: Position): Promise<boolean> => {
    const hold = player.lock.hold('cutscene');
    let backToTabs: (() => void) | undefined;
    try {
        for (let tick = 0; tick < Ticks.SET_OFF; tick++) {
            setDarkness(player, tick === 0 ? 1 : 3);
            await schedule(1);
        }
        const arena = openArena(player, { around: new Position(seat.x, seat.y, 0), sealed: true });
        setDarkness(player, 4);
        setVarbit(player, RIDE_VARBIT, CANOE_TYPES.indexOf(type) + 1);
        player.outgoingPackets.setMinimapState(MinimapState.BLACK);
        backToTabs = putTabsAway(player);
        for (const piece of scenery) {
            void drift(arena, piece);
        }
        for (let tick = 1; tick <= Ticks.RIDE; tick++) {
            await schedule(1);
            if (!arena.open) {
                return false;
            }
            if (tick === 1) {
                setDarkness(player, 2);
                player.camera.moveTo({ x: seat.x + CAMERA.dx, y: seat.y, height: CAMERA.height });
                player.camera.lookAt({ ...seat, height: CAMERA.height });
                player.playAnimation(Seq.PADDLE);
                player.playSound(CanoeSound.PADDLE, PADDLE_SOUND_PLAYS);
            } else if (tick === 2) {
                setDarkness(player, 0);
            } else if (tick >= Ticks.RIDE - Ticks.DARKEN) {
                setDarkness(player, Math.min(4, tick - (Ticks.RIDE - Ticks.DARKEN) + 1) as 1 | 2 | 3 | 4);
            }
        }
        player.stopAnimation();
        player.camera.reset();
        player.teleport(landing);
        await schedule(1);
        return true;
    } finally {
        setVarbit(player, RIDE_VARBIT, 0);
        setDarkness(player, 0);
        player.outgoingPackets.setMinimapState(MinimapState.NORMAL);
        backToTabs?.();
        hold.release();
    }
};
