import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { playerInteractionActionHandler } from '@engine/action/pipe/player-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { attackRefused } from './core/attack-rules';
import { isAutocasting } from './core/autocast';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { canAttackPlayer, pvpStrategy } from './core/pvp';
import { restoreSkull } from './core/skull';
import { isWalkingOn } from './core/walking-on';

/**
 * The Attack option on another player, which the client offers everywhere: a fight under the Wilderness rules.
 */
const attack: playerInteractionActionHandler = ({ player, otherPlayer }) => {
    if (attackRefused(player, otherPlayer, isAutocasting(player) ? 'magic' : 'other') || !canAttackPlayer(player, otherPlayer)) {
        return;
    }
    startCombat(player, otherPlayer, pvpStrategy(player, otherPlayer));
};

/**
 * Auto-retaliate against a player: the same flinch as against an NPC, under the same Wilderness rules.
 */
const retaliate: combatHitActionHandler = ({ source, target }) => {
    const player = target as Player;
    const attacker = source as Player | null;
    if (!attacker || !player.settings.autoRetaliateEnabled || player.interaction.active || isDying(player) || isDying(attacker)) {
        return;
    }
    if (isWalkingOn(player)) {
        return;
    }
    if (attackRefused(player, attacker, isAutocasting(player) ? 'magic' : 'other', true) || !canAttackPlayer(player, attacker)) {
        return;
    }
    const state = combatStateOf(player);
    const now = player.tickQueue.currentTick;
    const strategy = pvpStrategy(player, attacker);
    if (now >= state.nextAttackTick) {
        state.nextAttackTick = now + Math.floor(strategy.speed(player) / 2);
    }
    startCombat(player, attacker, strategy);
};

const onLogin: playerInitActionHandler = ({ player }) => restoreSkull(player);

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_player',
    hooks: [
        { type: 'player_interaction', options: 'attack', walkTo: false, handler: attack },
        { type: 'combat_hit', targets: 'player', sources: 'player', handler: retaliate },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
