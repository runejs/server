import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Seq, mesbox, thievingLevel } from './thieving';

/**
 * The Varrock Museum's curator, whose pocket holds something only during The Golem (Lost City 377's curator.rs2). That quest is
 * not built; whoever builds it gives the display case's key here.
 */
const CURATOR = 'rs:curator';
const LEVEL = 25;

const pickCuratorsPocket = ({ player }: NpcInteractionAction): void => {
    if (thievingLevel(player) < LEVEL) {
        mesbox(player, `You need a Thieving level of ${LEVEL} to do that.`);
        return;
    }
    player.playAnimation(Seq.PICKPOCKET);
    player.sendMessage("You attempt to pick the curator's pocket, but he doesn't have anything of note.");
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_curator_pocket',
    hooks: [{ type: 'npc_interaction', npcs: CURATOR, options: 'pickpocket', walkTo: true, handler: pickCuratorsPocket }],
};

export default plugin;
