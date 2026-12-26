import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';

/**
 * Has something go on in a part of the mine for as long as any player is in it, a tick at a time, and stand still when nobody is there to see
 * it. For the hook of whoever comes in; what it needs is made anew each time somebody comes into an empty part.
 */
export const whileWatched = (area: Area, begin: () => (players: Player[]) => void): areaEnterActionHandler => {
    let isRunning = false;
    const inside = (): Player[] =>
        activeWorld.playerList.filter((player): player is Player => !!player && areaContains(area, player.position));
    return async () => {
        if (isRunning) {
            return;
        }
        isRunning = true;
        try {
            await activeWorld.ticks(1);
            const tick = begin();
            for (let players = inside(); players.length; players = inside()) {
                tick(players);
                await activeWorld.ticks(1);
            }
        } finally {
            isRunning = false;
        }
    };
};

export const npcsOf = (keys: string[], area: Area): Npc[] =>
    activeWorld.npcList.filter((npc): npc is Npc => !!npc && keys.includes(npc.key) && areaContains(area, npc.position));
