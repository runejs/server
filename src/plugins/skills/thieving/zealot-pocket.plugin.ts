import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * The zealot by the Haunted Mine, whose pocket holds a key only once a player knows of it, in the quest. That is not built;
 * whoever builds it gives the key here.
 */
const ZEALOT = 'rs:zealot';

// UNVERIFIED (MF-85): the words are the OSRS wiki's alone (Transcript:Zealot). A film of 2005-07 would settle them.
const lookHimOver = ({ player }: NpcInteractionAction): void => {
    player.sendMessage("I doubt he's got much of value on him.");
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_zealot_pocket',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ZEALOT,
            options: 'pickpocket',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: lookHimOver,
        },
    ],
};

export default plugin;
