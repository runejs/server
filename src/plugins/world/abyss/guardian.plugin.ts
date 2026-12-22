import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { IN_COMBAT_TICKS } from '@plugins/combat/core/combat-state';
import { setNpcAttackRule } from '@plugins/combat/core/npc-attacks';
import { withinMeleeReach } from '@plugins/combat/core/reach';

/**
 * How an abyssal guardian fights: it "initiate[s] attack with melee, but use[s] ranged if attacked first or the player is
 * attacking them from a distance" (the OSRS wiki, Abyssal guardian).
 *
 * UNVERIFIED (CB-7): the wiki's page is today's. A 2005-07 video of one set upon would settle it.
 */
const GUARDIAN = 'rs:abyssal_guardian';

interface Fight {
    opponent: Actor;
    /** Whether the opponent struck before the guardian did. */
    struckFirst: boolean;
    /** The tick of the last blow either way: a fight is over when none has come for as long as combat lasts. */
    lastBlow: number;
    /** The tick the opponent last struck it from beyond its reach. */
    struckFromAfar: number;
}
const fights = new WeakMap<Npc, Fight>();

const fightWith = (npc: Npc, opponent: Actor): Fight | undefined => {
    const fight = fights.get(npc);
    return fight?.opponent === opponent && npc.tickQueue.currentTick - fight.lastBlow <= IN_COMBAT_TICKS ? fight : undefined;
};

const blow = (npc: Npc, opponent: Actor, byOpponent: boolean): void => {
    const now = npc.tickQueue.currentTick;
    const fight = fightWith(npc, opponent) ?? {
        opponent,
        struckFirst: byOpponent,
        lastBlow: now,
        struckFromAfar: Number.NEGATIVE_INFINITY,
    };
    fight.lastBlow = now;
    if (byOpponent && !withinMeleeReach(npc, opponent)) {
        fight.struckFromAfar = now;
    }
    fights.set(npc, fight);
};

const struck: combatHitActionHandler = ({ source, target }) => {
    if (source && isPlayer(source)) {
        blow(target as Npc, source, true);
    }
};

const strikes: npcAttackActionHandler = ({ npc, target }) => {
    blow(npc, target, false);
};

setNpcAttackRule('abyssal_guardian', (npc, target, attack) => {
    if (npc.key !== GUARDIAN) {
        return true;
    }
    const fight = fightWith(npc, target);
    const fromAfar =
        fight !== undefined && !withinMeleeReach(npc, target) && npc.tickQueue.currentTick - fight.struckFromAfar <= IN_COMBAT_TICKS;
    const shoots = fight?.struckFirst === true || fromAfar;
    return (attack.type === 'ranged') === shoots;
});

const plugin: ContentPlugin = {
    pluginId: 'rs:abyssal_guardian',
    hooks: [
        // Before the hit has it fight back (npc-combat.plugin.ts): whether it keeps or flees an opponent out there goes by
        // how far it reaches, which is its missile's only once it is known to have been struck first
        { type: 'combat_hit', targets: 'npc', npcs: GUARDIAN, priority: 10, handler: struck },
        { type: 'npc_attack', npcs: GUARDIAN, handler: strikes },
    ],
};

export default plugin;
