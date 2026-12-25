import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { random } from '@engine/util/rng';
import { isPlayer } from '@engine/world/actor/util';
import { nextPouch } from '@plugins/skills/runecrafting/essence-pouches.plugin';

/**
 * The Abyss's creatures drop essence pouches, the medium to the giant one, each only once the player has every smaller one (RuneScape wiki, 26
 * October 2006), beside whatever their drop tables give. That it is these three and not the small one, its page of 27 June 2007 has in words.
 */
const CREATURES = ['rs:abyssal_leech', 'rs:abyssal_guardian', 'rs:abyssal_walker'];

/**
 * One kill in 42, all three alike: a Jagex developer's figure (Mod John C, 20 July 2014, on the OSRS wiki's Abyssal leech),
 * and what the guardian and the walker had until 12 August 2026 (their pages' changes). 2009scape's 12 in 750 has no source.
 */
const CHANCE = 1 / 42;

/** As long as the creatures' other drops lie there. */
const LIES_FOR_TICKS = 200;

const dropPouch: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || random() >= CHANCE) {
        return;
    }
    const itemId = nextPouch(killer);
    if (itemId !== null) {
        npc.instance.spawnWorldItem({ itemId, amount: 1 }, npc.position.clone(), { owner: killer, expires: LIES_FOR_TICKS });
    }
};

export default {
    pluginId: 'rs:abyss_pouch_drops',
    hooks: [{ type: 'npc_death', npcs: CREATURES, handler: dropPouch }],
};
