import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { watchDungeons } from './dungeon';
import { type Home, homeOf } from './home';
import { heardIn, isInCage, underfoot } from './pitfall';

/**
 * What an oubliette's floor does to whoever is in its cage while challenge mode is on, the house's owner too. The fire takes one to three hitpoints every tick
 * (OSRS, rsprox 2872 ticks 1299 to 1314). In the pool tentacles come up beside them, two or three at a time, each with a blow a tick later and then every four,
 * of which nine in ten do nothing (rsprox 2873 ticks 3963 to 4112, 80 blows; 0 to 4 on the OSRS wiki, which says they cannot be fought).
 *
 * UNVERIFIED (MF-166): how soon another comes and how long each stays, fitted to the sounds of the one hundred and fifty ticks recorded. More of them would
 * settle it.
 */
const BURNS: [number, number] = [1, 3];

const TENTACLE = 'rs:tentacle';
/** tentacle_monster_attack */
const LASHES = 3618;
const APPEARS = 'rs:sound/poh_tentacle_appear';
const GOES = 'rs:sound/poh_tentacle_dissappear';
const BLOW_TICKS = 4;
const HITS_ONE_IN = 10;
const HURTS: [number, number] = [1, 3];
const MOST = 3;
const COMES_ONE_IN = 12;
const STAYS: [number, number] = [5, 45];

interface Tentacle {
    npc: Npc;
    player: Player;
    home: Home;
    /** The ticks of its next blow, and of its going. */
    blow: number;
    goes: number;
}
const tentacles = new Set<Tentacle>();
const coming = new WeakSet<Player>();

const sink = (tentacle: Tentacle): void => {
    tentacles.delete(tentacle);
    heardIn(tentacle.home, tentacle.npc, GOES);
    tentacle.npc.despawn();
};

const rise = async (player: Player, home: Home): Promise<void> => {
    const { x, y, level } = player.position;
    const room = home.roomOf(player.position)!;
    const beside = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ]
        .map(([dx, dy]) => new Position(x + dx, y + dy, level))
        .filter(tile => isInCage(home, room, tile) && ![...tentacles].some(({ npc }) => npc.position.equals(tile)));
    if (!beside.length) {
        return;
    }
    coming.add(player);
    const npc = await activeWorld.spawnNpc(TENTACLE, beside[randomBetween(0, beside.length - 1)], 'SOUTH', 0, home.instance, {
        respawn: false,
    });
    coming.delete(player);
    if (!home.manned || homeOf(player) !== home) {
        npc.despawn();
        return;
    }
    const now = activeWorld.currentTick;
    npc.face(player, false, false, false);
    heardIn(home, npc, APPEARS);
    tentacles.add({ npc, player, home, blow: now + 1, goes: now + randomBetween(...STAYS) });
};

const lash = (tentacle: Tentacle, now: number): void => {
    const { npc, player, home } = tentacle;
    if (now >= tentacle.goes || homeOf(player) !== home || underfoot(home, player) !== 'tentacle_pool') {
        sink(tentacle);
        return;
    }
    if (now >= tentacle.blow) {
        tentacle.blow = now + BLOW_TICKS;
        npc.playAnimation(LASHES);
        dealDamage(player, { damage: randomBetween(1, HITS_ONE_IN) === 1 ? randomBetween(...HURTS) : 0, atOnce: true });
    }
};

watchDungeons({
    tick: home => {
        const now = activeWorld.currentTick;
        for (const tentacle of tentacles) {
            if (tentacle.home === home) {
                lash(tentacle, now);
            }
        }
        for (const player of home.instance.players.values()) {
            const floor = underfoot(home, player);
            if (floor === 'flame_pit') {
                dealDamage(player, { damage: randomBetween(...BURNS), atOnce: true });
            } else if (floor === 'tentacle_pool' && !player.lock.locked && !coming.has(player)) {
                const about = [...tentacles].filter(one => one.player === player).length;
                if (about === 0 || (about < MOST && random() < 1 / COMES_ONE_IN)) {
                    void rise(player, home);
                }
            }
        }
    },
    rests: home => tentacles.forEach(tentacle => tentacle.home === home && sink(tentacle)),
});

export default { pluginId: 'rs:house_oubliette', hooks: [] } satisfies ContentPlugin;
