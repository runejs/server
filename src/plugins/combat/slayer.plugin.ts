import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc } from '@engine/world/actor/util';
import table from '../../../data/config/slayer.json';
import { setAttackRule } from './core/attack-rules';

/**
 * Slayer monsters a player cannot fight below their Slayer level (gap 15), by any means: a blow, a shot or a spell.
 * The levels are data/config/slayer.json's, by our NPC keys (`npm run npcs:slayer-levels`).
 */

const levels = (table as { levels: Record<string, number> }).levels;

/** The Slayer level an NPC needs, if it is a slayer monster. */
export const slayerLevelOf = (npcKey: string): number | undefined => levels[npcKey];

setAttackRule('slayer', (player, target) => {
    if (!isNpc(target)) {
        return undefined;
    }
    const needed = slayerLevelOf(target.key);
    if (needed === undefined || player.skills.slayer.level >= needed) {
        return undefined;
    }
    return `You need a Slayer level of ${needed} to know how to wound this monster.`;
});

const plugin: ContentPlugin = {
    pluginId: 'rs:slayer',
    hooks: [],
};

export default plugin;
