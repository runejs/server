import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { askForWisdom } from './oracle-wisdom';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'oracle' }], askForWisdom());
};

export default {
    pluginId: 'rs:oracle',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:oracle', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
