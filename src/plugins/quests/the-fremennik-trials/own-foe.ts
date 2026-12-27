import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';

/** A monster that has come for one player alone, whom nobody else may strike: the Draugen, and Koschei in each of his forms. */
interface Foe {
    npc: Npc;
    player: Player;
    /** The tick in which it is gone, if it still stands. */
    until: number;
    /** What anybody else who goes for it is told. */
    refusal: string;
}
const foes = new Map<Npc, Foe>();

export const foeOf = (player: Player): Npc | undefined => [...foes.values()].find(foe => foe.player === player && foe.npc.exists)?.npc;
export const isFoeOf = (npc: Npc, player: Player): boolean => foes.get(npc)?.player === player;

/** Gone without a fall. */
export const vanishes = (npc: Npc): void => {
    if (npc.exists) {
        npc.despawn();
    }
};

const goesInTime = async (foe: Foe): Promise<void> => {
    while (foe.npc.exists && activeWorld.currentTick < foe.until) {
        await schedule(foe.until - activeWorld.currentTick);
    }
    if (!isDying(foe.npc)) {
        vanishes(foe.npc);
    }
};

/** For so many ticks from now, whatever was meant before. */
export const staysOn = (npc: Npc, ticks: number): void => {
    const foe = foes.get(npc);
    if (foe) {
        foe.until = activeWorld.currentTick + ticks;
    }
};

/** Within a tile or two of the player, for so many ticks, or until they have gone from the world. */
export const comesFor = async (player: Player, key: string, { refusal, stays }: { refusal: string; stays: number }): Promise<Npc> => {
    const at = freeTileAround(player, player.position, 1, 2) ?? player.position.copy();
    const npc = await activeWorld.spawnNpc(key, at, 'SOUTH', 0, player.instance, { respawn: false });
    const foe: Foe = { npc, player, refusal, until: activeWorld.currentTick + stays };
    foes.set(npc, foe);
    const forget = player.onLeave(() => vanishes(npc));
    npc.onLeave(() => {
        foes.delete(npc);
        forget();
    });
    void goesInTime(foe);
    return npc;
};

setAttackRule('fremennik-trials', (player, target) => {
    const foe = isNpc(target) ? foes.get(target) : undefined;
    return foe && foe.player !== player ? foe.refusal : undefined;
});
