import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { rubMountedGlory } from '@plugins/items/teleports/teleport-jewellery.plugin';
import { homeOf } from './home';
import { piecesOf } from './rooms';

/** The amulet of glory on a quest hall's wall: rubbed as one from the pack, and it never runs out. */
const glory = piecesOf('quest_hall', 'guild_trophy').find(({ key }) => key === 'amulet_of_glory')!;

const rub: objectInteractionActionHandler = ({ player }) => {
    const home = homeOf(player);
    if (home && !player.delayManager.isDelayed()) {
        void rubMountedGlory(player, () => homeOf(player) === home);
    }
};

export default {
    pluginId: 'rs:house_quest_hall',
    hooks: [{ type: 'object_interaction', objectIds: glory.objects, options: 'rub', walkTo: true, handler: rub }],
} satisfies ContentPlugin;
