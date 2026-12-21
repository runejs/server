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
    PORT_SARIM_TO_KARAMJA: 5,
    KARAMJA_TO_PORT_SARIM: 6,
    BRIMHAVEN_TO_ARDOUGNE: 8,
} as const;

export interface Voyage {
    /** Where the ship arrives, as the arrival message names it. */
    place: string;
    route: number;
    /** The tile on the ship's deck the player arrives on. */
    destination: Position;
}

/**
 * The ship is at sea until nine ticks after the fare is paid, as OSRS records it twice (cap1434: paid at 2541 and
 * 3719, arrived at 2550 and 3728); Lost City's p_delay(7) would be eight.
 */
const VOYAGE_DELAY = 8;

/** Puts the side tabs away, or back as the player had them: their attack styles and their own spellbook. */
const showTabs = (player: Player, shown: boolean): void => {
    defaultPlayerTabWidgets().forEach((widgetId, tab) => {
        if (TABS_LEFT_OPEN.has(tab)) {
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

/**
 * Sails the player: `boarding` is the message as they board, after which they are at sea for p_delay(7) and arrive at
 * the voyage's destination.
 */
export const setSail = async (player: Player, voyage: Voyage, boarding: string): Promise<void> => {
    player.outgoingPackets.updateClientConfig(JOURNEY_VARP, voyage.route);
    player.interfaceState.openWidget(SHIP_JOURNEY, { slot: 'screen' });
    player.music.jingle(SAILING_JINGLE);
    showTabs(player, false);
    player.sendMessage(boarding);
    try {
        await player.delayManager.scriptDelay(VOYAGE_DELAY);
    } catch {
        // The player left the world at sea; they log back in where they boarded
        return;
    }
    showTabs(player, true);
    player.interfaceState.closeAllSlots();
    player.teleport(voyage.destination);
    await dialogue([player], [text => `The ship arrives at ${voyage.place}.`]);
};

/** Port Sarim's sailors' voyage, and the customs officer's back from Musa Point. */
export const TO_KARAMJA: Voyage = { place: 'Karamja', route: Route.PORT_SARIM_TO_KARAMJA, destination: new Position(2956, 3143, 1) };
export const TO_PORT_SARIM: Voyage = {
    place: 'Port Sarim',
    route: Route.KARAMJA_TO_PORT_SARIM,
    destination: new Position(3032, 3217, 1),
};
/** The customs officers' voyage from Brimhaven, to Ardougne (Lost City 377's customs_officer.rs2: 1_41_51_59_4). */
export const TO_ARDOUGNE: Voyage = {
    place: 'Ardougne',
    route: Route.BRIMHAVEN_TO_ARDOUGNE,
    destination: new Position(2683, 3268, 1),
};
