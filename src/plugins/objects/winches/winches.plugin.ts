import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/** Lumbridge Castle's, the Wilderness's and the Fishing Trawler's winches, which do nothing (Lost City 377, OSRS wiki). The Dig Site's two are its quest's. */
const jammed: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage("It seems the winch is jammed - I can't move it.");
};

export default {
    pluginId: 'rs:winches',
    hooks: [{ type: 'object_interaction', objectIds: ['rs:object/255'], options: ['operate'], walkTo: true, handler: jammed }],
} as ContentPlugin;
