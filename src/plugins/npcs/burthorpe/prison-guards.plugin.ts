import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { dropFor, ownsAny } from '@plugins/combat/core/drop-for';
import { CELL_KEYS, Stage, hasMark, stageOf } from '@plugins/quests/troll-stronghold/stages';

/**
 * Twig and Berry, who guard the Troll Stronghold's prison, asleep or awake: each leaves the key to a cell for a killer who has none, carried or
 * banked (Lost City 377's mountain_troll.rs2; tip.it, 12 October 2006: "Pickpocket him (or kill him) for the key"). Once the prisoner is free they
 * leave it no more.
 */
const KEYS: Record<string, string> = {
    'rs:twig:1126': 'rs:cell_key_1',
    'rs:twig:1128': 'rs:cell_key_1',
    'rs:berry': 'rs:cell_key_2',
    'rs:berry:1129': 'rs:cell_key_2',
};

const hasFreed = (player: Player, key: string): boolean =>
    key === CELL_KEYS.godric ? stageOf(player) >= Stage.freedGodric : hasMark(player, 'freedEadgar');

const loseTheKey: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer) && !hasFreed(killer, KEYS[npc.key]) && !ownsAny(killer, KEYS[npc.key])) {
        dropFor(npc, killer, KEYS[npc.key]);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:troll_prison_guards',
    hooks: [{ type: 'npc_death', npcs: Object.keys(KEYS), handler: loseTheKey }],
};

export default plugin;
