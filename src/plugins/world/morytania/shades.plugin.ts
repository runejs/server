import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { RISEN, SHADOWS, felled, follow, reaches, strikes, struck } from './shades';

const plugin: ContentPlugin = {
    pluginId: 'rs:shades',
    hooks: [
        { type: 'npc_init', npcs: SHADOWS, handler: follow },
        { type: 'npc_attack', npcs: SHADOWS, handler: reaches },
        { type: 'combat_hit', targets: 'npc', npcs: SHADOWS, handler: struck },
        { type: 'combat_hit', sources: 'npc', targets: 'player', npcs: RISEN, handler: strikes },
        { type: 'npc_defeat', npcs: [...SHADOWS, ...RISEN], handler: felled },
    ],
};

export default plugin;
