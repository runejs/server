import type { Player } from '@engine/world/actor/player/player';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { EDMOND } from './stages';

/** Those who speak up unasked, themselves if they are about and by their heads alone if not. */
const NEAR = 20;
export const edmondSpeaker = (player: Player) => ({
    npc: EDMOND.map(key => npcNear(player, key, NEAR)).find(Boolean) ?? 'rs:edmond',
    key: 'edmond',
});
export const speaker = (player: Player, npcKey: string, key: string) => ({ npc: npcNear(player, npcKey, NEAR) ?? npcKey, key });
