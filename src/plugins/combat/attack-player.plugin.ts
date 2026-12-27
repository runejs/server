import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { playerInteractionActionHandler } from '@engine/action/pipe/player-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type Player, registerPlayerOption } from '@engine/world/actor/player/player';
import { WILDERNESS_AREAS, inWilderness } from './core/areas';
import { attackRefused } from './core/attack-rules';
import { isAutocasting } from './core/autocast';
import { startCombat } from './core/combat-loop';
import { combatStateOf, flinchTicks, isDying } from './core/combat-state';
import { FIGHT_OPTION, pvpStrategy } from './core/pvp';
import { canAttackPlayer } from './core/pvp-terms';
import { restoreSkull } from './core/skull';
import { playerStrategy } from './core/strategies/player';
import { isWalkingOn } from './core/walking-on';

/**
 * The Attack option on another player, or a duellist's Fight: a fight under the rules of where they stand.
 */
const attack: playerInteractionActionHandler = ({ player, otherPlayer }) => {
    const strategy = playerStrategy(player);
    if (
        attackRefused(player, otherPlayer, isAutocasting(player) ? 'magic' : 'other') ||
        !canAttackPlayer(player, otherPlayer, strategy.means)
    ) {
        return;
    }
    startCombat(player, otherPlayer, pvpStrategy(player, otherPlayer, strategy));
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
    const own = playerStrategy(player);
    if (
        attackRefused(player, attacker, isAutocasting(player) ? 'magic' : 'other', 'unasked') ||
        !canAttackPlayer(player, attacker, own.means, true)
    ) {
        return;
    }
    const state = combatStateOf(player);
    const now = player.tickQueue.currentTick;
    const strategy = pvpStrategy(player, attacker, own);
    if (now >= state.nextAttackTick) {
        state.nextAttackTick = now + flinchTicks(strategy.speed(player));
    }
    startCombat(player, attacker, strategy);
};

/**
 * "Attack" is on other players only where one may fight them: Lost City 377 gives it on entering the Wilderness and
 * takes it on leaving (wilderness.rs2), and settles it at login (login.rs2). The first row is the client's choice: it
 * puts Attack last on a player of a higher combat level, whatever placement it is sent.
 */
registerPlayerOption({ option: 'Attack', index: 1, placement: 'BOTTOM', onlyWhenShown: true });
/** A duellist's word for it, in the same place and first of all: a left click (on film: video HFp6hOkiCns, 16 July 2006, at 8:38). */
registerPlayerOption({ option: FIGHT_OPTION, index: 1, placement: 'TOP', onlyWhenShown: true });

const offerAttack = (player: Player): void => player.showPlayerOption('Attack', inWilderness(player.position));

const crossedBorder: areaEnterActionHandler & areaLeaveActionHandler = ({ player }) => offerAttack(player);

const onLogin: playerInitActionHandler = ({ player }) => {
    restoreSkull(player);
    offerAttack(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_player',
    hooks: [
        { type: 'player_interaction', options: ['attack', FIGHT_OPTION.toLowerCase()], walkTo: false, handler: attack },
        { type: 'combat_hit', targets: 'player', sources: 'player', handler: retaliate },
        { type: 'player_init', handler: onLogin },
        { type: 'area_enter', areas: WILDERNESS_AREAS, handler: crossedBorder },
        { type: 'area_leave', areas: WILDERNESS_AREAS, handler: crossedBorder },
    ],
};

export default plugin;
