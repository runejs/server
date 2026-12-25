import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isPlayer } from '@engine/world/actor/util';
import { dropFor, ownsAny } from '@plugins/combat/core/drop-for';

/**
 * Twig and Berry, who guard the Troll Stronghold's prison, asleep or awake: each leaves the key to a cell for a killer who has none, carried or
 * banked (Lost City 377's mountain_troll.rs2; tip.it, 12 October 2006: "Pickpocket him (or kill him) for the key"). Once the prisoner is free they
 * leave it no more, which is for Troll Stronghold to say when it is built.
 */
const KEYS: Record<string, string> = {
    'rs:twig:1126': 'rs:cell_key_1',
    'rs:twig:1128': 'rs:cell_key_1',
    'rs:berry': 'rs:cell_key_2',
    'rs:berry:1129': 'rs:cell_key_2',
};

const loseTheKey: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer) && !ownsAny(killer, KEYS[npc.key])) {
        dropFor(npc, killer, KEYS[npc.key]);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:troll_prison_guards',
    hooks: [{ type: 'npc_death', npcs: Object.keys(KEYS), handler: loseTheKey }],
};

export default plugin;
