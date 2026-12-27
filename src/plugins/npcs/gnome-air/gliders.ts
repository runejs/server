import type { ButtonAction } from '@engine/action/pipe/button.action';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { isDone } from '@plugins/quests/the-grand-tree/stages';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';

/**
 * Gnome Air's gliders, on the 435's own map of them (138), which draws the flight by varp 153: Lost City 377's gnome_glider.rs2. Every flight
 * is to the Grand Tree or from it, as the map has none between the others.
 *
 * UNVERIFIED (CQ-119): how long a flight is, and that one comes down on a tile beside the landing as often as on it. A film of one would settle
 * both.
 */
export const GLIDER_MAP = 138;
const JOURNEY = 153;
const NO_JOURNEY = -1;

const LANDINGS = {
    taQuirPriw: new Position(2465, 3501, 3),
    gandius: new Position(2971, 2969, 0),
    sindarpos: new Position(2850, 3497, 0),
    lemantoAndra: new Position(3320, 3430, 0),
    karHewo: new Position(3284, 3211, 0),
} as const;
type Landing = keyof typeof LANDINGS;

/** What is clicked on the map; the sixth, Lemantolly Undri, comes with One Small Favour, and has a sign of its own (19) while the mouse is on it. */
const PLACES: Record<number, Landing | null> = {
    26: 'gandius',
    27: 'taQuirPriw',
    28: 'sindarpos',
    29: 'lemantoAndra',
    30: 'karHewo',
    19: null,
    31: null,
};
export const PLACE_BUTTONS = Object.keys(PLACES).map(Number);

/** The varp's value for each flight there is a picture of. The one to Lemanto Andra is one way: it crashes. */
const FLIGHTS: Partial<Record<`${Landing} ${Landing}`, number>> = {
    'taQuirPriw sindarpos': 1,
    'sindarpos taQuirPriw': 2,
    'taQuirPriw lemantoAndra': 3,
    'taQuirPriw karHewo': 4,
    'karHewo taQuirPriw': 5,
    'gandius taQuirPriw': 6,
    'taQuirPriw gandius': 7,
};

const NEAR = 8;
/** The landing a player stands by; the pilots do not stand still, and so neither do those who speak to them. */
export const landingBy = (position: Position): Landing | null => {
    const isNear = ({ x, y, level }: Position): boolean =>
        level === position.level && Math.abs(position.x - x) <= NEAR && Math.abs(position.y - y) <= NEAR;
    return (Object.keys(LANDINGS) as Landing[]).find(landing => isNear(LANDINGS[landing])) ?? null;
};

export const flightNumber = (from: Landing, to: Landing): number | null => FLIGHTS[`${from} ${to}`] ?? null;

/** The landing or a tile beside it, whichever it falls on, of those that are open from there. */
const comesDownAt = (player: Player, landing: Position): Position => {
    const about = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => new Position(landing.x + dx, landing.y + dy, landing.level)));
    const open = about.filter(tile => tile.equals(landing) || player.pathfinding.canMoveTo(landing, tile));
    return open[randomBetween(0, open.length - 1)];
};

export const opensGliderMap = (player: Player): void => {
    player.interfaceState.openWidget(GLIDER_MAP, { slot: 'screen' });
};

export const picksPlace = async ({ player, buttonId }: ButtonAction): Promise<void> => {
    const from = landingBy(player.position);
    const to = PLACES[buttonId];
    if (!from || !isDone(player)) {
        return;
    }
    if (from === to) {
        player.sendMessage("You're already there.");
        return;
    }
    const flight = to && flightNumber(from, to);
    if (!to || !flight) {
        player.sendMessage("You can't go there at the moment.");
        return;
    }
    const lands = evenIfTheyLeave(player, () => player.teleport(comesDownAt(player, LANDINGS[to])));
    player.outgoingPackets.updateClientConfig(JOURNEY, flight);
    await onObstacle(player, async () => {
        await pDelay(0);
        lands();
        await pDelay(2);
        if (player.inWorld) {
            player.outgoingPackets.updateClientConfig(JOURNEY, NO_JOURNEY);
            player.interfaceState.closeAllSlots();
        }
    });
};
