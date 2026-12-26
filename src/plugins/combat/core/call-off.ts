import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf } from './combat-state';
import { callOffRetreat } from './retreat';

/**
 * Has everybody who fights this one leave off, wherever they stand; its own fight goes on. For one that falls and is spared: whoever
 * struck it down strikes no more, as at any death.
 */
export const endFightsWith = (target: Actor): void => {
    for (const attacker of combatStateOf(target).attackers.keys()) {
        const theirs = combatStateOf(attacker);
        if (theirs.target === target) {
            theirs.target = null;
        }
    }
};

/**
 * Ends the fight between an NPC and a player at once, neither of them dead: a boss weakened, a beaten foe who yields. The blow that
 * brings the NPC to nothing has it run from the player, or set out for them, before it is known that it is spared: that ends too, and it
 * stands where it is.
 */
export const callOffFight = (npc: Npc, player: Player): void => {
    for (const actor of [npc, player]) {
        const state = combatStateOf(actor);
        if (state.target === npc || state.target === player) {
            state.target = null;
        }
    }
    callOffRetreat(npc);
    npc.interrupt('interaction');
    npc.interaction.cancel();
    npc.walkingQueue.clear();
};
