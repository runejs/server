import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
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
 * A boss's turn may be one of its phase's specials instead of its swing.
 */
const attacks: npcAttackActionHandler = ({ npc, target, replace }) => {
    const special = fightOf(npc)?.special(target);
    if (special) {
        replace(special.perform, { speed: special.speed });
    }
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
        { type: 'npc_attack', handler: attacks },
        { type: 'npc_defeat', handler: defeated },
        { type: 'npc_death', handler: died },
    ],
};

export default plugin;
