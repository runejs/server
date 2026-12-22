import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { WILDERNESS_AREAS, inWilderness } from './core/areas';

/**
 * The 435's two interfaces with the skull and "Level: N" in the corner of the game view. Each works the level out from
 * where the player stands, by its own southern edge (y 3520, and 9920 under the ground), so the server only opens and
 * closes them: at the border and at login, as Lost City 377 does (wilderness.rs2, login.rs2).
 */
const SURFACE = 381;
const UNDERGROUND = 380;
/** The dungeons lie this far north of the land above them. */
const UNDERGROUND_FROM_Y = 6400;

const overlayAt = (position: Position): number | null => {
    if (!inWilderness(position)) {
        return null;
    }
    return position.y >= UNDERGROUND_FROM_Y ? UNDERGROUND : SURFACE;
};

const showLevel = ({ player }: { player: Player }): void => {
    const overlay = overlayAt(player.position);
    if (overlay !== null) {
        player.interfaceState.openScreenOverlayWidget(overlay);
        return;
    }
    player.interfaceState.closeScreenOverlayWidget(SURFACE);
    player.interfaceState.closeScreenOverlayWidget(UNDERGROUND);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:wilderness_level',
    hooks: [
        { type: 'player_init', handler: showLevel },
        { type: 'area_enter', areas: WILDERNESS_AREAS, handler: showLevel },
        { type: 'area_leave', areas: WILDERNESS_AREAS, handler: showLevel },
    ],
};

export default plugin;
