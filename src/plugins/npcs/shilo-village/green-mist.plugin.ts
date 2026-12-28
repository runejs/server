import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { schedule } from '@engine/world/task';
import { mistRises } from './green-mist';

/** Rashiliyia's zombies leave the mist behind, four ticks after they are gone (OSRS 552 t14886, 1885 t23107); her skeletons do not. */
const ZOMBIES = ['rs:undead_one:504', 'rs:undead_one:505'];
const AFTER = 4;

const leavesMist: npcDeathActionHandler = async ({ npc }) => {
    const { instance } = npc;
    const at = npc.position.copy();
    await schedule(AFTER);
    await mistRises(instance, at);
};

export default {
    pluginId: 'rs:green_mist',
    // Nobody waits for it: the zombie is gone meanwhile
    hooks: [{ type: 'npc_death', npcs: ZOMBIES, handler: action => void leavesMist(action) }],
} satisfies ContentPlugin;
