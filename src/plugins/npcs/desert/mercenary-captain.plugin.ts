import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';

/**
 * The Mercenary Captain at the gate of the Desert Mining Camp, watched, quest or none (Lost City 377's mercenary_captain.rs2; the
 * OSRS wiki's Transcript:The Tourist Trap has the same). Talking to him is The Tourist Trap's.
 */
const watch = async ({ player }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        [
            text =>
                `You watch the Mercenary Captain for some time.\nHe has a large metal key attached to his belt.\nYou notice that he usually gets his men to do his dirty work.`,
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:mercenary_captain',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:mercenary_captain', options: 'watch', walkTo: true, handler: watch }],
};

export default plugin;
