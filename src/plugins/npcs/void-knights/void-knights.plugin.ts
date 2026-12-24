import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { OUTPOST_SQUIRE_TALK, VOID_KNIGHT_TALK } from './talk';

/** The Void Knights about their outpost, and the squires there who keep no shop. */
const KNIGHTS = [3786, 3787, 3788, 3789].map(id => `rs:void_knight:${id}`);
const SQUIRES = [3790, 3791, 3792, 3793].map(id => `rs:squire:${id}`);

const talk =
    (tree: DialogueTree): npcInteractionActionHandler =>
    ({ player, npc }) =>
        dialogue([player, { npc, key: 'knight' }], tree);

const plugin: ContentPlugin = {
    pluginId: 'rs:void_knights',
    hooks: [
        { type: 'npc_interaction', npcs: KNIGHTS, options: 'talk-to', walkTo: true, handler: talk(VOID_KNIGHT_TALK) },
        { type: 'npc_interaction', npcs: SQUIRES, options: 'talk-to', walkTo: true, handler: talk(OUTPOST_SQUIRE_TALK) },
    ],
};

export default plugin;
