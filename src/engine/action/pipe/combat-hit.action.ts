import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import type { AttackType, CombatType, Stance } from '@engine/action/pipe/combat-modifier.action';
import type { Actor, ActorType } from '@engine/world/actor/actor';
import { isNpc, isPlayer } from '@engine/world/actor/util';

/**
 * A hit as it landed on its target: the damage taken, and what dealt it.
 */
export interface CombatHit {
    // Hitpoints taken; zero for a miss
    damage: number;
    // A miss shows a blue splat, a hit a red one, poison a green one
    kind: 'hit' | 'miss' | 'poison';
    combatType?: CombatType;
    attackType?: AttackType;
    // The stance the attacker used, which decides the experience a player earns for the hit
    stance?: Stance;
    // A ring of recoil's return blow, which no ring recoils from in turn
    recoil?: boolean;
    // The combat spell of a player's that dealt it, by key
    spell?: string;
    // A blow with nobody behind it (a cart, a crane): for all else it is a hazard, but it is heard on the armour when it does nothing
    unowned?: boolean;
    // No splat is shown of it: a spell that splashed, a shove
    unseen?: boolean;
    // It put nobody in combat: whoever it struck does not fight back by themselves
    unnoticed?: boolean;
}

/**
 * Defines a combat hit hook: content that reacts to a hit having landed, such as experience, a quest counting
 * kills, poison being applied, or an NPC deciding to retaliate. Every matching hook runs.
 */
export interface CombatHitActionHook extends ActionHook<CombatHitAction, combatHitActionHandler> {
    combatTypes?: CombatType | CombatType[];
    // Whether the hit came from a player or an NPC. Omit for either.
    sources?: ActorType | ActorType[];
    // Whether the hit landed on a player or an NPC. Omit for either.
    targets?: ActorType | ActorType[];
    // NPC keys; matches when the NPC on either side of the hit is one of them.
    npcs?: string | string[];
}

export type combatHitActionHandler = (action: CombatHitAction) => void | Promise<void>;

export interface CombatHitAction {
    hit: CombatHit;
    // Who dealt it; null for damage with no actor behind it, such as poison
    source: Actor | null;
    target: Actor;
    // The poison severity the blow carried, for a venomous weapon or creature; the poison plugin applies it
    poison?: number;
}

const involvedNpcKey = (action: CombatHitAction): string | null => {
    if (isNpc(action.target)) {
        return action.target.key;
    }
    if (action.source && isNpc(action.source)) {
        return action.source.key;
    }
    return null;
};

const involvedPlayer = (action: CombatHitAction) => {
    if (isPlayer(action.target)) {
        return action.target;
    }
    if (action.source && isPlayer(action.source)) {
        return action.source;
    }
    return null;
};

const combatHitActionPipe = async (action: CombatHitAction): Promise<void> => {
    const npcKey = involvedNpcKey(action);
    const player = involvedPlayer(action);
    const hooks = getActionHooks<CombatHitActionHook>('combat_hit').filter(
        hook =>
            (!hook.combatTypes || (action.hit.combatType !== undefined && stringHookFilter(hook.combatTypes, action.hit.combatType))) &&
            (!hook.sources || (action.source !== null && stringHookFilter(hook.sources, action.source.type))) &&
            (!hook.targets || stringHookFilter(hook.targets, action.target.type)) &&
            (!hook.npcs || (npcKey !== null && stringHookFilter(hook.npcs, npcKey))) &&
            (player === null || questHookFilter(player, hook)),
    );

    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * Combat hit pipe definition.
 */
export default ['combat_hit', combatHitActionPipe] as ActionPipe;
