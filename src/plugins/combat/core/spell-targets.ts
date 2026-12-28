import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { CombatSpell } from './spells';

/** What a combat spell does to an NPC that is no creature to fight: a thing that answers to magic in its own way. */
export type SpellAnswer = (player: Player, npc: Npc, spell: CombatSpell) => void;

const answers = new Map<string, SpellAnswer>();

/** Has these NPCs answer the spells cast on them, in place of a fight. */
export const answerSpells = (npcs: string[], answer: SpellAnswer): void => npcs.forEach(key => answers.set(key, answer));

export const spellAnswerOf = (npc: Npc): SpellAnswer | undefined => answers.get(npc.key);

const uncrumbled = new Set<string>();

/** Has these undead withstand Crumble Undead. */
export const withstandCrumbling = (npcs: string[]): void => npcs.forEach(key => uncrumbled.add(key));

export const withstandsCrumbling = (npc: Npc): boolean => uncrumbled.has(npc.key);
