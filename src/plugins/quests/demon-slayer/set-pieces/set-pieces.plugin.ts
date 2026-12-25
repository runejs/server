import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { isPlayer } from '@engine/world/actor/util';
import { fightOf } from '../../../bosses/boss-fight';
import { askAgain, weaken } from '../../../bosses/weakened';
import { WIZARD_KEYS, delrithWeakened, onWizardDeath } from './delrith';

/**
 * Delrith in his own fight, brought to nothing, is spared and weakened rather than killed; his weakened form's Banish
 * asks for the incantation again, for a player who walked off or was hit while saying it.
 */
const defeated: npcDefeatActionHandler = ({ npc, spare }) => {
    const fight = fightOf(npc);
    if (!fight || fight.id !== 'boss:delrith') {
        return;
    }
    spare();
    weaken(npc, fight.player, delrithWeakened);
};

const banish: npcInteractionActionHandler = ({ player, npc }) => {
    if (isPlayer(player)) {
        void askAgain(npc, player);
    }
};

export default {
    pluginId: 'rs:demon_slayer_set_pieces',
    hooks: [
        { type: 'npc_defeat', npcs: 'rs:delrith', handler: defeated },
        { type: 'npc_death', npcs: WIZARD_KEYS, handler: onWizardDeath },
        { type: 'npc_interaction', npcs: 'rs:weakened_delrith', options: 'banish', walkTo: true, handler: banish },
    ],
};
