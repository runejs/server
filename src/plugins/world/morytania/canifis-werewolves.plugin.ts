import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { setPhase } from '@plugins/combat/core/boss';
import { isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { wieldedWeapon } from '@plugins/combat/core/weapons';

/**
 * Canifis's people are werewolves: struck by a player without Wolfbane in hand, one turns into its wolf, whole but for that
 * blow, and is a person again 500 ticks on (Lost City 377's canafis_citizen.rs2; 499 recorded, cap91). Struck with
 * Wolfbane it stays as it is (the OSRS wiki). OSRS's sequence for the change came with its later wolves: the 435 has none. The sound of it,
 * lycanthropy, the 435 has: heard with the sequence, sixteen changes of sixteen recorded (86 t12243, 365, 1850).
 *
 * UNVERIFIED (MT-87): that it was heard in 2006, and in the tick of the change, which in OSRS is the third after the sound. A film with the
 * game's sound of 2005 to 2007 would settle it.
 */
const WOLVES = new Map([
    ['rs:man:1024', 'rs:wolfman'],
    ['rs:man:1025', 'rs:wolfman:1031'],
    ['rs:man:1026', 'rs:wolfman:1032'],
    ['rs:woman:1027', 'rs:wolfwoman'],
    ['rs:woman:1028', 'rs:wolfwoman:1034'],
    ['rs:woman:1029', 'rs:wolfwoman:1035'],
]);
const WOLFBANE = 'rs:wolfbane';
const WOLF_TICKS = 500;
const CHANGES = { sound: 'rs:sound/lycanthropy', heardWithin: 5 };

/** The tick each last turned: a change back is only for the turn it was set for. */
const turnedAt = new WeakMap<Npc, number>();

const turn = async (npc: Npc, damage: number): Promise<void> => {
    const person = npc.key;
    const wolf = WOLVES.get(person)!;
    setPhase(npc, wolf);
    setHitpoints(npc, Math.max(1, maxHitpointsOf(npc) - damage));
    npc.stopAnimation();
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, CHANGES.sound, 1, CHANGES.heardWithin, CHANGES.heardWithin);
    const turned = npc.tickQueue.currentTick;
    turnedAt.set(npc, turned);
    await schedule(WOLF_TICKS);
    if (npc.exists && turnedAt.get(npc) === turned && npc.key === wolf && !isDying(npc)) {
        setPhase(npc, person);
    }
};

const struck: combatHitActionHandler = ({ source, target, hit }) => {
    if (source && wieldedWeapon(source as Player)?.key !== WOLFBANE) {
        void turn(target as Npc, hit.damage);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:canifis_werewolves',
    hooks: [{ type: 'combat_hit', targets: 'npc', sources: 'player', npcs: [...WOLVES.keys()], handler: struck }],
};

export default plugin;
