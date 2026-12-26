import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { isPlayer } from '@engine/world/actor/util';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { addFavour, cleanupOf, isAbout, mayHelp } from './favour';

/**
 * What the village owes one who kills what threatens it: the lines and the Agility are on film (BnpIKA5_dXQ, 13 March 2007) and
 * recorded (OSRS, capture 1858), the favour is the OSRS wiki's, in tenths of a percent. Whoever strikes it down has the favour, not
 * whoever disturbed it. The spiders and tribesmen that go about by themselves count too, once Murcaily has paid the first sticks.
 */
interface Worth {
    favour: [least: number, most: number];
    agility?: number;
}
const TOUGH: Worth = { favour: [10, 20] };
const VICTIM: Worth = { favour: [30, 30] };
const WORTH: Record<string, Worth> = {
    'rs:jungle_spider:2491': TOUGH,
    'rs:jungle_spider': TOUGH,
    'rs:tribesman:2497': TOUGH,
    'rs:tribesman': TOUGH,
    'rs:bush_snake': { favour: [10, 10] },
    'rs:large_mosquito': { favour: [10, 10], agility: 17.5 },
    'rs:mosquito_swarm': { favour: [10, 10], agility: 35 },
    'rs:mosquito_swarm:2495': { favour: [10, 10], agility: 75 },
    'rs:broodoo_victim:2499': VICTIM,
    'rs:broodoo_victim:2501': VICTIM,
    'rs:broodoo_victim:2503': VICTIM,
};

const thank: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer) || !isAbout(killer)) {
        return;
    }
    const { favour, agility } = WORTH[npc.key];
    if (agility) {
        killer.sendMessage('You gain experience in agility for defeating such an agile foe.');
        killer.skills.addExp('agility', agility);
    }
    const { paid } = cleanupOf(killer);
    if (mayHelp(killer) && (paid || !npc.respawns)) {
        addFavour(killer, randomBetween(...favour));
        killer.sendMessage('You get favour for killing a threat to the village.');
    }
};

/**
 * Insect repellent halves what a mosquito can do, down to nothing much, and keeps it off for six seconds: the OSRS wiki's Insect
 * repellent and Mosquito swarm; the sound is the one Jagex named for it.
 */
const MOSQUITOES = ['rs:large_mosquito', 'rs:mosquito_swarm', 'rs:mosquito_swarm:2495'];
const KEPT_OFF = 10;
const repel: itemOnNpcActionHandler = ({ player, npc }) => {
    player.face(npc);
    // UNVERIFIED (MT-64), heard in no recording and on no film: TBCU_repellant by Jagex's name for the sound alone.
    player.playSound('rs:sound/tbcu_repellant');
    for (const skill of ['attack', 'strength', 'defence'] as const) {
        npc.skills.setLevel(skill, Math.max(1, Math.floor(npc.skills.getLevel(skill) / 2)));
    }
    const state = combatStateOf(npc);
    state.nextAttackTick = Math.max(state.nextAttackTick, npc.tickQueue.currentTick + KEPT_OFF);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_threats',
    hooks: [
        { type: 'npc_death', npcs: Object.keys(WORTH), handler: thank },
        { type: 'item_on_npc', npcs: MOSQUITOES, itemIds: 'rs:insect_repellent', walkTo: true, handler: repel },
    ],
};

export default plugin;
