import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';

/** Whether an NPC lets a blow of somebody's go unanswered: monkeys that a quest has make off instead. */
export type MeekRule = (npc: Npc, struckBy: Actor) => boolean;

const rules = new Map<string, MeekRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setMeekRule = (name: string, rule: MeekRule): void => {
    rules.set(name, rule);
};

export const isMeekTowards = (npc: Npc, struckBy: Actor): boolean => [...rules.values()].some(rule => rule(npc, struckBy));
