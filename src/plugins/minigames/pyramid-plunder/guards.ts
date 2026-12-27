import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isDying } from '@plugins/combat/core/combat-state';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * What sleeps in a sarcophagus and what crawls in a chest: 70 mummies and 49 swarms of the recordings 1857, 552, 549 and 1843. Each is there at once on the
 * tile of whoever woke it, without a sound of its own, and gone when they are put elsewhere.
 */
export const MUMMIES = ['rs:mummy:2015', 'rs:mummy:2016', 'rs:mummy:2017', 'rs:mummy:2018', 'rs:mummy:2019'];
export const SCARABS = 'rs:scarab_swarm:4500';

/** From their coming until they turn on the player, and strike from the next tick but one (mummy) or this one (scarabs) on. */
const MUMMY_LOOKS_AFTER = 1;
const MUMMY_STRIKES_AFTER = 3;
const SCARABS_TURN_AFTER = 4;
/** Both at once strike one player, who may strike back at either and hears of nothing (1857, t21167 to t21173; 1843, t3005), though the ground is single combat's. */
const BESIDE = { besideOthers: true };
/** scarab_spiral: up out of the chest */
const COMES_UP = 1949;

const wokenBy = new WeakMap<Npc, Player>();
const awake = new WeakMap<Player, Set<Npc>>();

/** "Only at the one who woke them" (the RuneScape wiki, September 2008, of the scarabs; a mummy goes for others too). */
setHuntRule('pyramid-plunder-scarabs', (npc, player) => npc.key !== SCARABS || (wokenBy.get(npc) ?? player) === player);

const comes = async (player: Player, key: string): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(key, player.position.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    wokenBy.set(npc, player);
    const theirs = awake.get(player) ?? new Set();
    awake.set(player, theirs.add(npc));
    npc.onLeave(() => {
        theirs.delete(npc);
        if (isDying(npc) && !player.hasLeft) {
            player.sendMessage(key === SCARABS ? 'The scarabs scuttle away.' : "The mummy you're fighting vanishes in a cloud of smoke.");
        }
    });
    return npc;
};

const isStillAt = (npc: Npc, player: Player): boolean => npc.exists && !isDying(npc) && !player.hasLeft && !isDying(player);

export const wakesMummy = async (player: Player): Promise<void> => {
    const mummy = await comes(player, MUMMIES[randomBetween(0, MUMMIES.length - 1)]);
    await activeWorld.ticks(MUMMY_LOOKS_AFTER);
    if (!isStillAt(mummy, player)) {
        return;
    }
    mummy.face(player, false);
    await activeWorld.ticks(MUMMY_STRIKES_AFTER - MUMMY_LOOKS_AFTER);
    if (isStillAt(mummy, player)) {
        turnOn(mummy, player, BESIDE);
    }
};

export const scarabsCome = async (player: Player): Promise<void> => {
    const scarabs = await comes(player, SCARABS);
    scarabs.playAnimation(COMES_UP);
    await activeWorld.ticks(SCARABS_TURN_AFTER);
    if (isStillAt(scarabs, player)) {
        turnOn(scarabs, player, BESIDE);
    }
};

/** They stay behind, and are gone. */
export const leavesGuards = (player: Player): void => {
    for (const npc of [...(awake.get(player) ?? [])]) {
        if (npc.exists && !isDying(npc)) {
            npc.despawn();
        }
    }
};
