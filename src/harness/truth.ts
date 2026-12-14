import { type EquipmentSlot, getEquipmentSlot } from '@engine/config/item-config';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { skillDetails } from '@engine/world/actor/skills';
import { isNpc } from '@engine/world/actor/util';
import { wildernessLevel } from '@plugins/combat/core/areas';
import { hitpointsOf, inCombat, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { isSkulled } from '@plugins/combat/core/skull';
import { activePrayers } from '@plugins/combat/prayer/prayers';

/**
 * How far around the player `truth()` reports NPCs: the loaded scene, roughly.
 */
const NPC_TRUTH_DISTANCE = 33;

export interface NpcTruth {
    key: string;
    index: number;
    position: { x: number; y: number; level: number };
    hitpoints: number;
    maxHitpoints: number;
    dying: boolean;
    /** The key of the actor the NPC is fighting, or the player's name */
    target: string | null;
    /** Current levels of the combat stats, which a curse lowers */
    skills: Record<string, number>;
    frozen: boolean;
}

export interface PlayerTruth {
    tick: number;
    player: {
        username: string;
        position: { x: number; y: number; level: number };
        inventory: Array<{ slot: number; itemId: number; amount: number }>;
        /** What is worn, by equipment slot name */
        equipment: Partial<Record<EquipmentSlot, number>>;
        skills: Record<string, { level: number; exp: number }>;
        /** Run energy as a whole percentage */
        runEnergy: number;
        combat: {
            inCombat: boolean;
            dying: boolean;
            target: string | null;
            hitpoints: number;
            maxHitpoints: number;
            poison: number;
            skulled: boolean;
            wildernessLevel: number;
            frozen: boolean;
        };
        prayers: string[];
    };
    npcs: NpcTruth[];
}

const targetName = (target: Actor | null): string | null => {
    if (!target) {
        return null;
    }
    return isNpc(target) ? target.key : (target as Player).username;
};

/**
 * Server-side state of a player and the NPCs around them, for the author's assertion after the player has acted.
 */
export const playerTruth = (player: Player): PlayerTruth => {
    const skills: PlayerTruth['player']['skills'] = {};
    player.skills.values.forEach((value, index) => {
        const detail = skillDetails[index];
        if (detail) {
            skills[detail.name.toLowerCase()] = { level: value.level, exp: value.exp };
        }
    });

    const npcs = activeWorld.findNearbyNpcs(player.position, NPC_TRUTH_DISTANCE, player.instance.instanceId).map<NpcTruth>(npc => ({
        key: npc.key,
        index: npc.worldIndex,
        position: { x: npc.position.x, y: npc.position.y, level: npc.position.level },
        hitpoints: hitpointsOf(npc),
        maxHitpoints: maxHitpointsOf(npc),
        dying: isDying(npc),
        target: targetName(npc.metadata.combat?.target ?? null),
        skills: Object.fromEntries(
            (['attack', 'strength', 'defence', 'magic', 'ranged'] as const).map(skill => [skill, npc.skills.get(skill).level]),
        ),
        frozen: npc.isFrozen(),
    }));

    return {
        tick: activeWorld.currentTick,
        player: {
            username: player.username,
            position: { x: player.position.x, y: player.position.y, level: player.position.level },
            inventory: player.inventory.items
                .map((item, slot) => (item ? { slot, itemId: item.itemId, amount: item.amount } : null))
                .filter((item): item is { slot: number; itemId: number; amount: number } => item !== null),
            equipment: Object.fromEntries(
                player.equipment.items
                    .map((item, index) => (item ? [getEquipmentSlot(index), item.itemId] : null))
                    .filter((entry): entry is [EquipmentSlot, number] => entry !== null),
            ),
            skills,
            runEnergy: Math.floor(player.runEnergy / 100),
            combat: {
                inCombat: inCombat(player),
                dying: isDying(player),
                target: targetName(player.metadata.combat?.target ?? null),
                hitpoints: hitpointsOf(player),
                maxHitpoints: maxHitpointsOf(player),
                poison: player.metadata.combat?.poison ?? 0,
                skulled: isSkulled(player),
                wildernessLevel: wildernessLevel(player.position),
                frozen: player.isFrozen(),
            },
            prayers: activePrayers(player).map(prayer => prayer.key),
        },
        npcs,
    };
};
