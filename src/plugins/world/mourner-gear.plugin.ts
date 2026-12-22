import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { setHuntRule } from '@plugins/combat/core/hunt';

/**
 * The Mourners of the hideout under West Ardougne set upon everyone but one dressed as they are, in all six pieces (the OSRS
 * wiki, Mourner: aggressive "unless wearing full mourner gear"). Either pair of trousers does.
 */
const MOURNER = 'rs:mourner:2373';
const OUTFIT = [
    ['rs:gas_mask'],
    ['rs:mourner_top'],
    ['rs:mourner_trousers', 'rs:mourner_trousers:6067'],
    ['rs:mourner_gloves'],
    ['rs:mourner_boots'],
    ['rs:mourner_cloak'],
];

const dressedAsOne = (player: Player): boolean => {
    const worn = new Set(player.equipment.items.map(item => item?.itemId));
    return OUTFIT.every(either => either.some(key => worn.has(gameId(key))));
};

setHuntRule('mourners', (npc, player) => npc.key !== MOURNER || !dressedAsOne(player));

const plugin: ContentPlugin = { pluginId: 'rs:mourner_gear', hooks: [] };

export default plugin;
