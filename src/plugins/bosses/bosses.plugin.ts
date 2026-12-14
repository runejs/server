import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { fightOf } from './boss-fight';

/**
 * A hit on a boss may take it into its next phase.
 */
const struck: combatHitActionHandler = ({ target }) => {
    fightOf(target as Npc)?.checkPhase();
};

/**
 * A boss whose hitpoints are gone says its last line before it falls.
 */
const defeated: npcDefeatActionHandler = ({ npc }) => {
    fightOf(npc)?.defeated();
};

/**
 * A boss that dies is beaten.
 */
const died: npcDeathActionHandler = ({ npc }) => {
    void fightOf(npc)?.won();
};

const plugin: ContentPlugin = {
    pluginId: 'rs:bosses',
    hooks: [
        { type: 'combat_hit', targets: 'npc', handler: struck },
        { type: 'npc_defeat', handler: defeated },
        { type: 'npc_death', handler: died },
    ],
};

export default plugin;
