import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { tabIndex } from '@engine/interface/interface-state';
import { dialogue } from '@engine/world/actor/dialogue';
import { type Player, defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { showAttackStyleTab } from '@plugins/combat/attack-styles.plugin';
import { showSpellbook } from '@plugins/combat/core/spellbook';

/**
 * A voyage on a ship, as 2004Scape's `~set_sail` (interface_boat/scripts/sail.rs2) has it: the ship's journey opens
 * over the game with the ship sailing its route on the map, the sailing jingle plays, and every side tab but the
 * friends and ignore lists is put away. The player is held nine ticks, then arrives on the ship's deck and is told so.
 */

/** The ship journey: a map with a ship for each route, drawn while varp {@link JOURNEY_VARP} names its route. */
const SHIP_JOURNEY = 299;
const JOURNEY_VARP = 75;

/** The sailing jingle, 172: OSRS plays it on the voyage, 27,644 ms long, as our cache's is (rune-js-research). */
const SAILING_JINGLE = 'rs:sailing_journey';

/** The tabs left open while at sea: the friends and ignore lists. */
const TABS_LEFT_OPEN: ReadonlySet<number> = new Set([tabIndex.friends, tabIndex.ignores]);

/** The routes the ship journey draws (2004Scape's sail.constant). */
export const Route = {
    PORT_SARIM_TO_ENTRANA: 1,
    ENTRANA_TO_PORT_SARIM: 2,
    PORT_SARIM_TO_KARAMJA: 5,
    KARAMJA_TO_PORT_SARIM: 6,
    ARDOUGNE_TO_BRIMHAVEN: 7,
    BRIMHAVEN_TO_ARDOUGNE: 8,
    CAIRN_ISLE_TO_PORT_KHAZARD: 10,
    /** Murphy's trawler, out to sea and home (trawler_start.rs2, trawler_win.rs2). */
    TRAWLER_OUT: 11,
    TRAWLER_HOME: 12,
    CAIRN_ISLE_TO_PORT_SARIM: 13,
    // By Jagex's names for the ship's ways there, sarim_voidknight and voidknight_sarim
    PORT_SARIM_TO_VOID_KNIGHTS: 14,
    VOID_KNIGHTS_TO_PORT_SARIM: 15,
} as const;

export interface Voyage {
    /** Where the ship arrives, as the arrival message names it. */
    place: string;
    /** The ship's route on the {@link SHIP_JOURNEY}; none for a boat with a `journey` screen of its own. */
    route?: number;
    /** The interface shown at sea, if not the {@link SHIP_JOURNEY}, and the jingle played, if not the ships'. */
    journey?: number;
    jingle?: string;
    /** The ship's way over a `journey` of its own: the part of the screen that is the ship, and the movement that takes it along. */
    ship?: { child: number; animation: number };
    /** The side tabs left open at sea, if not the friends and ignore lists alone. */
    leftOpen?: ReadonlySet<number>;
    /** The tile the player arrives on, on the ship's deck or ashore. */
    destination: Position;
    /** The script's p_delay at sea, if not the Karamja boats' recorded nine ticks (p_delay(8)). */
    delay?: number;
    /** What the player is told on arriving, if not that the ship arrives at the place. */
    arrival?: string;
}

/**
 * The ship is at sea until nine ticks after the fare is paid, as OSRS records it twice (cap1434: paid at 2541 and
 * 3719, arrived at 2550 and 3728); Lost City's p_delay(7) would be eight.
 */
const VOYAGE_DELAY = 8;

/**
 * Puts the side tabs away, or back as the player had them: their attack styles and their own spellbook. The tabs in
 * `leftOpen` are left as they are; at sea, the friends and ignore lists.
 */
export const showTabs = (player: Player, shown: boolean, leftOpen: ReadonlySet<number> = TABS_LEFT_OPEN): void => {
    defaultPlayerTabWidgets().forEach((widgetId, tab) => {
        if (leftOpen.has(tab)) {
            return;
        }
        if (!shown) {
            player.setSidebarWidget(tab, null);
        } else if (tab === tabIndex.combat) {
            showAttackStyleTab(player);
        } else if (tab === tabIndex.spells) {
            showSpellbook(player);
        } else {
            player.setSidebarWidget(tab, widgetId);
        }
    });
};

/** Opens the ship's journey over the game, with the ship on this route, and has the jingle played. */
export const showJourney = (player: Player, route: number): void => {
    player.outgoingPackets.updateClientConfig(JOURNEY_VARP, route);
    player.interfaceState.openWidget(SHIP_JOURNEY, { slot: 'screen' });
    player.music.jingle(SAILING_JINGLE);
};

/**
 * Sails the player: `boarding` is the message as they board, if there is one, after which they are at sea for p_delay(7)
 * and arrive at the voyage's destination, having been told what `befell` them on the way. Resolves to whether they arrived and
 * read so.
 */
export const setSail = async (player: Player, voyage: Voyage, boarding: string | null, befell: string[] = []): Promise<boolean> => {
    if (voyage.route !== undefined) {
        player.outgoingPackets.updateClientConfig(JOURNEY_VARP, voyage.route);
    }
    player.interfaceState.openWidget(voyage.journey ?? SHIP_JOURNEY, { slot: 'screen' });
    if (voyage.journey !== undefined && voyage.ship) {
        player.outgoingPackets.playWidgetAnimation(voyage.journey, voyage.ship.child, voyage.ship.animation);
    }
    player.music.jingle(voyage.jingle ?? SAILING_JINGLE);
    showTabs(player, false, voyage.leftOpen);
    if (boarding) {
        player.sendMessage(boarding);
    }
    try {
        await player.delayManager.scriptDelay(voyage.delay ?? VOYAGE_DELAY);
    } catch {
        // Taken out of the world at sea by a stop of the server, which waits for nobody: they log back in where they boarded
        return false;
    }
    befell.forEach(message => player.sendMessage(message));
    showTabs(player, true, voyage.leftOpen);
    player.interfaceState.closeAllSlots();
    player.teleport(voyage.destination);
    return dialogue([player], [text => voyage.arrival ?? `The ship arrives at ${voyage.place}.`]);
};

/** Port Sarim's sailors' voyage, and the customs officer's back from Musa Point. */
export const TO_KARAMJA: Voyage = { place: 'Karamja', route: Route.PORT_SARIM_TO_KARAMJA, destination: new Position(2956, 3143, 1) };
export const TO_PORT_SARIM: Voyage = {
    place: 'Port Sarim',
    route: Route.KARAMJA_TO_PORT_SARIM,
    destination: new Position(3032, 3217, 1),
};
/** Captain Barnaby's voyage from Ardougne (Lost City 377's captain_barnaby.rs2: 1_43_50_23_34). */
export const TO_BRIMHAVEN: Voyage = {
    place: 'Brimhaven',
    route: Route.ARDOUGNE_TO_BRIMHAVEN,
    destination: new Position(2775, 3234, 1),
};
/** The customs officers' voyage from Brimhaven, to Ardougne (Lost City 377's customs_officer.rs2: 1_41_51_59_4). */
export const TO_ARDOUGNE: Voyage = {
    place: 'Ardougne',
    route: Route.BRIMHAVEN_TO_ARDOUGNE,
    destination: new Position(2683, 3268, 1),
};

/**
 * A ship's gangplank: whether it takes the player on board or off, the plank's own line as they board, and whether
 * boarding says "You board the ship." (Lost City 377's gangplank.rs2 leaves it out for the Entrana ships).
 */
export interface Gangplank {
    object: string;
    boarding: boolean;
    message?: string;
    quiet?: boolean;
    /** Turned the other way round in the map than the ships' of 2004 are: the Void Knights'. */
    turned?: boolean;
    /** What comes of it once the player is over. */
    crossed?: (player: Player) => void;
}

/** ~gangplank_dir_mod: west and north planks lead one way, east and south the other. */
const directionOf = (orientation: number): number => (orientation === 0 || orientation === 1 ? 1 : -1);

/**
 * Across a gangplank, as Lost City 377's _gangplank_board and _gangplank_disembark move the player: onto the plank,
 * and a tick later onto the deck a level up (or the quay a level down), two tiles on in the plank's direction. Off
 * the ship the step onto the plank is a walk, as OSRS records it (cap1434 t2556); on, Lost City's step.
 */
const cross =
    (plank: Gangplank): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const way = directionOf(object.orientation) * (plank.boarding ? 1 : -1) * (plank.turned ? -1 : 1);
        const alongX = object.orientation === 0 || object.orientation === 2;
        // Boarding steps +x for a west plank and -y for a north one
        const [dx, dy] = alongX ? [way, 0] : [0, -way];
        const levels = plank.boarding ? 1 : -1;
        const { x, y, level } = player.position;
        if (plank.boarding) {
            player.teleport(new Position(x + dx, y + dy, level));
        } else {
            const queue = player.walkingQueue;
            queue.clear();
            queue.valid = true;
            queue.add(x + dx, y + dy);
        }
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
        player.teleport(new Position(x + 3 * dx, y + 3 * dy, level + levels));
        if (plank.boarding) {
            if (!plank.quiet) {
                player.sendMessage('You board the ship.');
            }
            if (plank.message) {
                player.sendMessage(plank.message);
            }
        }
        plank.crossed?.(player);
    };

/** The hooks for a ship's gangplanks. */
export const gangplankHooks = (planks: readonly Gangplank[]) =>
    planks.map(plank => ({
        type: 'object_interaction' as const,
        objectIds: plank.object,
        options: 'cross',
        walkTo: true,
        handler: cross(plank),
    }));
