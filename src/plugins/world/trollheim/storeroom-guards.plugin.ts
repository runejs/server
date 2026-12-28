import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { looksOut } from '@plugins/quests/eadgars-ruse/storeroom';
import { ROUND_GUARDS, onRound, seenFrom } from './storeroom-rounds';

/** Goes his round for as long as he is there, whether anybody sees it or not: the eight have to keep in step. Whom he sees, he throws out. */
const keepsRound = async (guard: Npc): Promise<void> => {
    let clock = activeWorld.currentTick;
    const { x, y } = onRound(guard.key, clock);
    guard.markScripted();
    guard.rehome(new Position(x, y, guard.position.level), 0);
    while (guard.exists) {
        await guard.tickQueue.requestTicks({ ticks: 1 });
        looksOut(guard, seenFrom(guard.key, clock));
        const next = onRound(guard.key, ++clock);
        guard.walkingQueue.clear();
        guard.walkingQueue.valid = true;
        // Nobody stands in a guard's way (Lost City: `blockwalk=none`)
        guard.walkingQueue.scripted = true;
        guard.walkingQueue.add(next.x, next.y);
    }
};

const goesRound: npcInitActionHandler = ({ npc }) => {
    // Gone from the world: he goes round no more
    keepsRound(npc).catch(() => undefined);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:storeroom_guards',
    hooks: [{ type: 'npc_init', npcs: ROUND_GUARDS, handler: goesRound }],
};

export default plugin;
