import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';

/**
 * The Dramen tree in Entrana's dungeon, before Lost City's leprechaun has told the player of it (Lost City 377's
 * quest_zanaris.rs2). Lost City is not built, so that is every player: its tree spirit and its branches come with it.
 */
const DRAMEN_TREE = 'rs:object/1292';

const refuse: objectInteractionActionHandler = ({ player }) => {
    void dialogue([player], [text => `The tree seems to have a ominous aura to it.\nYou do not feel like chopping it down.`]);
};

export default {
    pluginId: 'rs:dramen_tree',
    hooks: [{ type: 'object_interaction', objectIds: DRAMEN_TREE, options: 'chop down', walkTo: true, handler: refuse }],
} as ContentPlugin;
