import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { ASK_TO_MEND, mendWornItem } from '@plugins/items/mend-worn-items';
import { openRewards } from '@plugins/minigames/pest-control/rewards.plugin';
import { OUTPOST_SQUIRE_TALK, VOID_KNIGHT_TALK } from './talk';

/**
 * The Void Knights about their outpost, the squires there who keep no shop, and the one in the smithy, who "will fix broken tools and
 * Barrows armour" (Jagex's guide to Pest Control).
 *
 * Not here: the tools, until random events break them.
 */
const KNIGHTS = [3786, 3787, 3788, 3789].map(id => `rs:void_knight:${id}`);
const SQUIRES = [3790, 3791, 3792, 3793].map(id => `rs:squire:${id}`);

const SMITH = 'rs:squire:3797';

const talk =
    (tree: DialogueTree): npcInteractionActionHandler =>
    ({ player, npc }) =>
        dialogue([player, { npc, key: 'knight' }, { npc, key: 'mender' }], tree);

const plugin: ContentPlugin = {
    pluginId: 'rs:void_knights',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: KNIGHTS,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk(VOID_KNIGHT_TALK),
        },
        {
            type: 'npc_interaction',
            npcs: SQUIRES,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk(OUTPOST_SQUIRE_TALK),
        },
        {
            type: 'npc_interaction',
            npcs: SMITH,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk(ASK_TO_MEND),
        },
        { type: 'npc_interaction', npcs: KNIGHTS, options: 'exchange', walkTo: true, handler: ({ player }) => openRewards(player) },
        { type: 'item_on_npc', npcs: SMITH, walkTo: true, handler: mendWornItem },
    ],
};

export default plugin;
