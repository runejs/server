import type { Player } from '@engine/world/actor/player/player';
import { skillDetails } from '@engine/world/actor/skills';
import { activeWorld } from '@engine/world';

export interface PlayerTruth {
    tick: number;
    player: {
        username: string;
        position: { x: number; y: number; level: number };
        inventory: Array<{ slot: number; itemId: number; amount: number }>;
        skills: Record<string, { level: number; exp: number }>;
    };
}

/**
 * Server-side state of a player, for the author's assertion after the player has acted.
 */
export const playerTruth = (player: Player): PlayerTruth => {
    const skills: PlayerTruth['player']['skills'] = {};
    player.skills.values.forEach((value, index) => {
        const detail = skillDetails[index];
        if (detail) {
            skills[detail.name.toLowerCase()] = { level: value.level, exp: value.exp };
        }
    });

    return {
        tick: activeWorld.currentTick,
        player: {
            username: player.username,
            position: { x: player.position.x, y: player.position.y, level: player.position.level },
            inventory: player.inventory.items
                .map((item, slot) => (item ? { slot, itemId: item.itemId, amount: item.amount } : null))
                .filter((item): item is { slot: number; itemId: number; amount: number } => item !== null),
            skills,
        },
    };
};
