import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { filter, map, merge, take } from 'rxjs';

/**
 * The ring of stone: put on, it turns the wearer into a rock, and "any attempts to do anything other than type via the chat box
 * will cause the user to return to normal" (Jagex's Knowledge Base, articles 1938 and 2161, 2 November 2006). The rock is
 * 2009scape's, and the panel over the side tabs with its Unmorph the cache's. The ring stays on afterwards: it came off by
 * itself only from 22 January 2007 (the OSRS wiki's changes).
 */
// UNVERIFIED (CW-65): that it makes no sound (2009scape plays the Easter ring's, easter06_human_into_egg, a sound half a year
// younger than the ring), and that a blow does not end it. A film of 2006 would settle both.
const RING_OF_STONE = 'rs:ring_of_stone';
const ROCK = 2626;
const UNMORPH_PANEL = 375;
const UNMORPH = 5;
const PANEL_GONE = 'panel gone';

const turnBack = (player: Player): void => {
    if (player.savedMetadata.npcTransformation === ROCK) {
        player.transformInto(null);
    }
};

const turnToStone = (player: Player): void => {
    player.interaction.cancel();
    player.walkingQueue.clear();
    player.interfaceState.openWidget(UNMORPH_PANEL, { slot: 'tabarea' });
    player.transformInto(ROCK);

    const stopListening = player.onLogout(() => turnBack(player));
    const { interfaceState } = player;
    const panelGone = interfaceState.closed.pipe(filter(({ widget }) => widget?.widgetId === UNMORPH_PANEL));
    merge(player.interrupted$, player.walkingQueue.movementEvent$, panelGone.pipe(map(() => PANEL_GONE)))
        .pipe(take(1))
        .subscribe(ended => {
            stopListening();
            turnBack(player);
            // Something else may be open there by now, or the client have closed it itself
            if (ended !== PANEL_GONE && interfaceState.widgetOpen('tabarea', UNMORPH_PANEL)) {
                interfaceState.closeAllSlots();
            }
        });
};

const putOn: equipmentChangeActionHandler = ({ player, equipmentSlot }) => {
    // What a player logs in wearing is told without its slot
    if (equipmentSlot) {
        turnToStone(player);
    }
};

/** Nobody logs in as a rock: the look is kept in the save, and a server that stopped had no time to take it off. */
const onLogin: playerInitActionHandler = ({ player }) => turnBack(player);

export default {
    pluginId: 'rs:ring_of_stone',
    hooks: [
        { type: 'equipment_change', eventType: 'equip', itemIds: RING_OF_STONE, multi: true, handler: putOn },
        {
            type: 'button',
            widgetId: UNMORPH_PANEL,
            buttonIds: UNMORPH,
            handler: ({ player }) => player.interfaceState.closeAllSlots(),
        },
        { type: 'player_init', handler: onLogin },
    ],
} satisfies ContentPlugin;
