import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Who may fish at a spot, for whatever stands behind it: a quest's own water, a fisherman who minds. False keeps them from it; why, it has
 * told them itself.
 */
export type SpotRule = (player: Player, spot: Npc) => boolean;

const rules = new Map<string, SpotRule>();

/** Sets the rule of the spots of this kind, by the NPC's key, in the place of any it had. */
export const setSpotRule = (npcKey: string, rule: SpotRule): void => {
    rules.set(npcKey, rule);
};

export const mayFishAt = (player: Player, spot: Npc): boolean => rules.get(spot.key)?.(player, spot) ?? true;
