import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * Fenkenstrain's castle, as it is to whoever has not been given his job: its four bookcases, two of which hide something from the one who
 * has. The line is recorded (OSRS cap369 t2387), and the wiki has it for anybody without the job (Transcript:Creature of Fenkenstrain,
 * rev 15407230). The clock, the canes and what else is in the castle come with the quest.
 */
export default {
    pluginId: 'rs:fenkenstrains_castle',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: 'rs:object/5166',
            options: 'search',
            walkTo: true,
            handler: ({ player }: ObjectInteractionAction) => player.sendMessage('It is a bookcase full of books.'),
        },
    ],
} satisfies ContentPlugin;
