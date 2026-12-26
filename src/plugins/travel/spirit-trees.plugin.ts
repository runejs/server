import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';

/**
 * The spirit trees of the Gnome Stronghold, the Tree Gnome Village, the woods north of Varrock and the Battlefield of Khazard. They carry
 * only the gnomes' friends: whoever has not finished The Grand Tree (the Stronghold's) or Tree Gnome Village (the others) hears this alone,
 * by Lost City 377's spirit_tree.rs2 and the OSRS wiki's transcript. Neither quest is built, so for now it is what everyone hears; the
 * journeys come with them.
 */
const TREES = ['rs:object/1293', 'rs:object/1294', 'rs:object/1317'];

export default {
    pluginId: 'rs:spirit_trees',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: TREES,
            options: 'talk-to',
            walkTo: true,
            handler: async ({ player }) => {
                await dialogue([player], [text => "The tree doesn't feel like talking."]);
            },
        },
    ],
} satisfies ContentPlugin;
