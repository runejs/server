import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Arena } from '@engine/world/arena';

/**
 * The cast members a quest has turned on a player. Turning one hostile can change it into another NPC (a knight
 * of the Round Table cannot fight, a black knight can), which changes its key, so the quest keeps its own record
 * of who it really is: its quest, its role and the key to change it back to.
 */
export interface TurnedCastMember {
    quest: string;
    role: string;
    castKey: string;
    /** For a fight in an arena: the arena, where this NPC is the cast member's private copy. */
    arena?: Arena;
    /** For a fight in the shared world: whom it was turned on, and for how many ticks each has not been in the fight. */
    foes?: Map<Player, number>;
}

const turned = new Map<string, TurnedCastMember>();

export const markTurned = (npc: Npc, member: TurnedCastMember): void => {
    turned.set(npc.uuid, member);
};

export const turnedCastMember = (npc: Npc): TurnedCastMember | undefined => turned.get(npc.uuid);

export const forgetTurned = (npc: Npc): void => {
    turned.delete(npc.uuid);
};
