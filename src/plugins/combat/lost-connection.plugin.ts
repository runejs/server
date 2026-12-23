import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { holdLostPlayers } from '@engine/world/actor/player/player';
import { carryFight } from './core/carry-fight';
import { hitpointsOf, isDying, stillInTheFight } from './core/combat-state';
import { die } from './core/death';

/**
 * Closing the client is no way out of a fight. Whoever does, or loses their connection, stays in the world for as long as the
 * logout button would refuse them, a minute at most, and whoever is dying until they are dead and back: what they lose is lost
 * (Lost City 377's engine, World.ts, processLogouts: no logout before p_preventlogout's 16 ticks are over but a forced one
 * after 60 seconds, and none at all in the middle of a death). Logging in anew meanwhile, they get themselves back as they stood, the
 * fight with them.
 *
 * UNVERIFIED (CB-43): that whoever is in no fight leaves at once. Lost City keeps everybody for 30 seconds. A film or a page of
 * 2006 about closing the window, or the wait before the next login, would settle it.
 */
holdLostPlayers('combat', { keeps: stillInTheFight, finishes: isDying, carries: carryFight });

/** One who was saved in the middle of dying, as the server stopped, dies of it now. */
const finishDeath: playerInitActionHandler = ({ player }) => {
    if (hitpointsOf(player) === 0) {
        void die(player, null);
    }
};

export default {
    pluginId: 'rs:lost_connection',
    hooks: [{ type: 'player_init', handler: finishDeath }],
} satisfies ContentPlugin;
