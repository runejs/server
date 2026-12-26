import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';

/** Something that befalls whoever is at a place, every so often and unasked: Lost City's zone that sets a timer. */
export interface PlaceTimer {
    /** Where it begins: on stepping in, or on logging in there. */
    from: Area;
    /** Where it goes on, if that is more. */
    within?: Area;
    /** After how many ticks it first comes. */
    first: number;
    /** What comes, and after how many ticks again; null when it is over until the player comes back. */
    comes: (player: Player) => number | null | Promise<number | null>;
}

/**
 * Waits so many ticks, and then for as long as anything is open in front of the player, a talk's box too: so do Lost City's timers (its
 * engine's canAccess), and the desert's heat in OSRS comes in the very tick the last box of a talk is clicked away (101 t8917, nine ticks
 * late; 1757 t22309; 1788 t7858), and in none of 132 beats while one stands.
 *
 * UNVERIFIED (CW-128): recorded for the heat alone. That Mort Myre's decay, Draynor Manor's vines and the cairn bridge wait as well is Lost
 * City 377's, whose timers they are; a recording of any of them with a talk open when it falls due would settle it.
 */
export const timerTicks = async (player: Player, ticks: number): Promise<void> => {
    await player.tickQueue.requestTicks({ ticks });
    while (player.interfaceState.widgetOpen('chatbox')) {
        await player.tickQueue.requestTicks({ ticks: 1 });
    }
};

/** The hooks that keep such a timer. It waits, as Lost City's do, for whatever holds the player or is open in front of them. */
export const placeTimer = ({ from, within = from, first, comes }: PlaceTimer) => {
    /** Each player's own timer: one who leaves and comes back starts anew. */
    const running = new WeakMap<Player, symbol>();

    const start = async (player: Player): Promise<void> => {
        const run = Symbol();
        running.set(player, run);
        let wait: number | null = first;
        try {
            while (wait !== null) {
                await timerTicks(player, wait);
                if (running.get(player) !== run || !areaContains(within, player.position)) {
                    return;
                }
                wait = await comes(player);
            }
        } catch {
            // Logged out
        }
    };

    return [
        { type: 'area_enter' as const, areas: from, handler: ({ player }: AreaEnterAction) => void start(player) },
        {
            type: 'player_init' as const,
            handler: ({ player }: PlayerInitAction) => {
                if (areaContains(from, player.position)) {
                    void start(player);
                }
            },
        },
    ];
};
