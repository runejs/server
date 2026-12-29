import { findItem } from '@engine/config/config-handler';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { inMultiwayArea } from './areas';
import { startCombat } from './combat-loop';
import { inCombat, isDying, underAttackBy } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { npcStrategy } from './strategies/npc';
import { isTolerated } from './tolerance';

/** The items whose wearer the NPC's aggression passes over (its combat config's `peaceful_to_wearers`). */
const peacefulItemIds = (npc: Npc): Set<number> =>
    new Set(
        (npcDetailsOf(npc)?.combat?.peacefulToWearers ?? [])
            .map(key => findItem(key)?.gameId)
            .filter((id): id is number => id !== undefined),
    );

/**
 * How far an aggressive NPC looks for players when its config does not say.
 */
const DEFAULT_AGGRESSION_RADIUS = 3;

export const aggressionRadiusOf = (npc: Npc): number => npcDetailsOf(npc)?.combat?.aggressionRadius ?? DEFAULT_AGGRESSION_RADIUS;

/**
 * Content's own say over whom an aggressive NPC sets upon: false leaves the player alone (the Mage Arena's battle
 * mages hunt only those who have beaten Kolodion).
 */
export type HuntRule = (npc: Npc, player: Player) => boolean;

const huntRules = new Map<string, HuntRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setHuntRule = (name: string, rule: HuntRule): void => {
    huntRules.set(name, rule);
};

/**
 * The players an aggressive NPC would go for: within its hunt range on its own level and in its sight, not dying, no stronger
 * than twice its own level, not yet tolerated (tolerance.ts), not wearing an item it is peaceful to, and not fighting
 * anyone else, since combat is single-way. The game rolls the same checks every tick for every NPC with a hunt mode.
 *
 * The range counts from the NPC's south-west tile, whatever its size, and so does the sight, from the player's tile to that one
 * (Lost City 377: HuntIterator, and check_vis=lineofsight in all its hunts but Count Draynor's). How far each kind looks is
 * plans/server/review/aggression-radius.md: recorded in OSRS, else Lost City 377's, else as many tiles as it is wide.
 *
 * `anyLevel` is for one that cannot fight, and has no config to say it: an egg that hatches, a spider that calls a vampire.
 */
export const huntTargets = (npc: Npc, radius: number, options: { anyLevel?: boolean } = {}): Player[] => {
    const box = radius * 2 + 1;
    const peaceful = peacefulItemIds(npc);
    const combat = npcDetailsOf(npc)?.combat;
    const ignoresTolerance = combat?.ignoresTolerance ?? false;
    return activeWorld.findNearbyPlayers(npc.position, box, npc.instance.instanceId).filter(player => {
        if (player.position.level !== npc.position.level || isDying(player) || player.lock.untouchable) {
            return false;
        }
        const dx = Math.abs(player.position.x - npc.position.x);
        const dy = Math.abs(player.position.y - npc.position.y);
        if (Math.max(dx, dy) > radius) {
            return false;
        }
        if (!hasLineOfSight(player.position, npc.position, 1, 1, npc.instance)) {
            return false;
        }
        if (!options.anyLevel && !combat?.huntsAnyLevel && player.skills.getCombatLevel() > npc.combatLevel * 2) {
            return false;
        }
        if ([...huntRules.values()].some(rule => !rule(npc, player))) {
            return false;
        }
        // Ten minutes in the area and the NPCs there are used to the player, unless this one never is
        if (!ignoresTolerance && isTolerated(player)) {
            return false;
        }
        // A god's followers leave alone one wearing his items
        if (peaceful.size && player.equipment.items.some(item => item && peaceful.has(item.itemId))) {
            return false;
        }
        return inMultiwayArea(npc.position) || underAttackBy(player).every(attacker => attacker === npc);
    });
};

/** Whether a script has the NPC on its way somewhere: it looks for nobody until it is there, as a worker is out of its cocoon first. */
const isBeingWalked = ({ walkingQueue }: Npc): boolean => walkingQueue.forced && walkingQueue.moving();

/**
 * Has an NPC look for someone to attack, if it has nothing else to do: one of those it would go for (huntTargets) is attacked in its next turn.
 * An NPC a script puts in the world looks for itself only in the second tick after, so one that strikes in the first has the script look for it.
 */
export const looksAround = (npc: Npc, radius = aggressionRadiusOf(npc)): void => {
    if (npc.interaction.active || isDying(npc) || inCombat(npc) || isBeingWalked(npc)) {
        return;
    }
    const found = huntTargets(npc, radius);
    if (found.length === 0) {
        return;
    }
    // One who stands further from its home than it goes is let be: Lost City 377 drops them in the tick it finds them
    const strategy = npcStrategy(npc);
    const targets = found.filter(player => strategy.holds?.(npc, player) ?? true);
    if (targets.length > 0) {
        startCombat(npc, targets[Math.floor(random() * targets.length)], strategy);
    }
};

/**
 * Keeps an aggressive NPC looking for someone to attack, every tick it has nothing else to do, for as long as
 * it is in the world. A hit or a fight within the last eight ticks pauses the search, as the game's
 * "not in combat" check does; finding someone starts the fight, and the search resumes when the fight ends.
 */
export const startHunting = (npc: Npc, radius: number): void => {
    const hunt = async (): Promise<void> => {
        while (npc.exists) {
            try {
                // Nobody near, nobody to find: the search may wait with the NPC's turn (Npc.mayPause)
                await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
            } catch {
                return;
            }
            looksAround(npc, radius);
        }
    };
    hunt();
};
