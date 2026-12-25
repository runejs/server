import type { Player } from '@engine/world/actor/player/player';
import { piecesOf } from './orders';

/** The free delivery token: its credits are the player's own, so one that is lost is given again. */
export const TOKEN = 'rs:reward_token:9474';

export const ownsToken = (player: Player): boolean => player.inventory.has(TOKEN) || player.bank.has(TOKEN);

export const tokenAwaits = (player: Player): boolean => piecesOf(player) > 0 && !ownsToken(player);
