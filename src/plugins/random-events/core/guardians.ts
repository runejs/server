import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { turnOn } from '@plugins/combat/core/turn-on';
import { eventOver } from './events';
import { type Act, bringAttacker, untilItLosesThem, visitOf, visitorTicks } from './visitors';

/**
 * The guardians: a monster of the player's own strength, disturbed by their work. It sets upon them until it is dead or they have
 * run from it, "though they won't wander far" (Jagex's article, 2 November 2006), and nobody else may fight it.
 */

/** Up to which combat level the first five of the six come; the sixth comes to anyone above (Zybez, 14 August 2006). */
const STRONGER_ABOVE = [10, 20, 40, 60, 90];

export const guardianFor = <T>(combatLevel: number, six: readonly T[]): T => {
    const tier = STRONGER_ABOVE.findIndex(level => combatLevel <= level);
    return six[tier === -1 ? STRONGER_ABOVE.length : tier];
};

export interface Guardian {
    /** Six NPCs, weakest first. */
    npcs: readonly string[];
    /** What it cries, and what is heard and seen, as it comes. */
    comes: Act;
    /** Ticks from its coming to its setting upon them. */
    after: number;
}

const LOOKS_UP_EVERY = 20;
const LEASH = 5;

export const bringGuardian = (player: Player, { npcs, comes, after }: Guardian): boolean =>
    bringAttacker(player, guardianFor(player.skills.getCombatLevel(), npcs), async visit => {
        const { npc } = visit;
        visit.over = true;
        eventOver(player);
        comes(visit);
        await visitorTicks(npc, after);
        turnOn(npc, player, { leash: npcDetailsOf(npc)?.combat?.maxRange ?? LEASH });
        await untilItLosesThem(visit, LOOKS_UP_EVERY);
        // Not one that has just been killed: its death takes it out of the world, with what it leaves
        if (npc.exists && !combatStateOf(npc).dying) {
            npc.despawn();
        }
    });

/** On film: y58EFTJNIH8, by Lost City's note (player_combat.rs2). */
setAttackRule('random-event-guardians', (player, target) => {
    const visit = target.type === 'npc' ? visitOf(target as Npc) : undefined;
    return visit && visit.player !== player ? "It's not after you." : undefined;
});
