import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { attackRefused } from './core/attack-rules';
import { isAutocasting } from './core/autocast';
import { startCombat } from './core/combat-loop';
import { combatStateOf, flinchTicks, isDying } from './core/combat-state';
import { goesUnnoticed, npcDetailsOf } from './core/npc-details';
import { mayAttackNpc, wieldsRequiredWeapon } from './core/npc-rules';
import { playerStrategy } from './core/strategies/player';
import { isWalkingOn } from './core/walking-on';

/**
 * The Attack option on an NPC: the player fights it with whatever they wield.
 */
const attack: npcInteractionActionHandler = ({ player, npc }) => {
    if (!attackRefused(player, npc, isAutocasting(player) ? 'magic' : 'other') && mayAttackNpc(player, npc)) {
        startCombat(player, npc, playerStrategy(player));
    }
};

/**
 * Auto-retaliate: a player hit by an NPC while doing nothing else, and going nowhere, fights back.
 */
const retaliate: combatHitActionHandler = ({ source, target }) => {
    const player = target as Player;
    if (!source || !player.settings.autoRetaliateEnabled || player.interaction.active || isDying(player) || isDying(source)) {
        return;
    }
    if (isWalkingOn(player) || goesUnnoticed(source)) {
        return;
    }
    // A creature that only one weapon can touch is not fought back without it
    const requirement = isNpc(source) ? npcDetailsOf(source)?.combat?.attackRequires : undefined;
    if (requirement && !wieldsRequiredWeapon(player, requirement)) {
        return;
    }
    if (attackRefused(player, source, isAutocasting(player) ? 'magic' : 'other', true)) {
        return;
    }
    // The flinch: a player hit while their timer is up swings back after half their weapon's rate
    const state = combatStateOf(player);
    const now = player.tickQueue.currentTick;
    const strategy = playerStrategy(player);
    if (now >= state.nextAttackTick) {
        state.nextAttackTick = now + flinchTicks(strategy.speed(player));
    }
    startCombat(player, source, strategy);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_npc',
    hooks: [
        // "Fight" is the bosses' attack option (General Graardor and his sergeants)
        { type: 'npc_interaction', options: ['attack', 'fight'], walkTo: false, handler: attack },
        { type: 'combat_hit', targets: 'player', sources: 'npc', handler: retaliate },
    ],
};

export default plugin;
