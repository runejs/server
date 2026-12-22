import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea, multiwayAreas } from './core/areas';

/** Whose client shows the crossed swords. A client starts without them at every login. */
const shownTo = new WeakSet<Player>();

/**
 * The crossed swords in the corner of the game view, where more than one may fight the same target: Lost City 377
 * tells the client whenever a player goes from a single-way zone to a multi-way one or back (NetworkPlayer.ts).
 */
const showSign = ({ player }: { player: Player }): void => {
    const multiway = inMultiwayArea(player.position);
    if (multiway === shownTo.has(player)) {
        return;
    }
    if (multiway) {
        shownTo.add(player);
    } else {
        shownTo.delete(player);
    }
    player.outgoingPackets.showMultiCombatSign(multiway);
};

const areas = multiwayAreas();

const plugin: ContentPlugin = {
    pluginId: 'rs:multi_combat_sign',
    hooks: [
        { type: 'player_init', handler: showSign },
        { type: 'area_enter', areas, handler: showSign },
        { type: 'area_leave', areas, handler: showSign },
    ],
};

export default plugin;
