import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { Npc } from '@engine/world/actor/npc';
import { QueueType } from '@engine/world/actor/tick-queue';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * Zanaris' fungi, mutated zygomites until they are picked. The pick is recorded three times on OSRS's ancient zygomites
 * (86): the player's hand and its sound; a tick later the fungus stirs with a graphic and a sound; two ticks after that
 * it is a zygomite, set on the player. No line is sent. The graphics are the 435 cache's own, one for each size.
 */
const FUNGI: Record<string, { zygomite: string; graphic: number }> = {
    'rs:fungi': { zygomite: 'rs:zygomite', graphic: 577 },
    'rs:fungi:3345': { zygomite: 'rs:zygomite:3347', graphic: 578 },
};
const PICK = 3335;
const PICK_SOUND = 2581;
const STIR = 3329;
// UNVERIFIED (MT-64), heard in no recording and on no film: zygo_grow by Jagex's name for the sound alone.
const STIR_SOUND = 1963;
const STIR_TICKS = 1;
const RISE_TICKS = 2;

const picked = new WeakSet<Npc>();

const pick: npcInteractionActionHandler = async ({ player, npc }) => {
    const fungus = FUNGI[npc.key];
    if (!fungus || picked.has(npc)) {
        return;
    }
    picked.add(npc);
    player.playAnimation(PICK);
    player.playSound(PICK_SOUND);
    try {
        await npc.tickQueue.requestTicks({ ticks: STIR_TICKS, type: QueueType.SOFT });
        npc.playAnimation(STIR);
        npc.playGraphics({ id: fungus.graphic, delay: 1, height: 0 });
        player.playSound(STIR_SOUND);
        await npc.tickQueue.requestTicks({ ticks: RISE_TICKS, type: QueueType.SOFT });
    } catch {
        return;
    }
    turnOn(npc, player, { as: fungus.zygomite });
};

export default {
    pluginId: 'rs:zygomite_fungi',
    hooks: [{ type: 'npc_interaction', npcs: Object.keys(FUNGI), options: 'pick', walkTo: true, handler: pick }],
};
