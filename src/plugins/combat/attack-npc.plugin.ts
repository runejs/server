import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea } from './core/areas';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying, underAttackBy } from './core/combat-state';
import { npcDetailsOf } from './core/npc-details';
import { playerStrategy } from './core/strategies/player';

/**
 * The Attack option on an NPC: the player fights it with whatever they wield.
 */
const attack: npcInteractionActionHandler = ({ player, npc }) => {
    if (!npcDetailsOf(npc)?.combat) {
        player.sendMessage("You can't attack that.");
        return;
    }
    if (isDying(npc)) {
        return;
    }
    // Single-way combat, the rule everywhere but the multi-way areas, judged where the NPC stands
    if (!inMultiwayArea(npc.position)) {
        if (underAttackBy(player).some(attacker => attacker !== npc)) {
            player.sendMessage("I'm already under attack!");
            return;
        }
        if (underAttackBy(npc).some(attacker => attacker !== player)) {
            player.sendMessage('Someone else is fighting that.');
            return;
        }
    }
    startCombat(player, npc, playerStrategy(player));
};

/**
 * Auto-retaliate: a player hit by an NPC while doing nothing else fights back.
 */
const retaliate: combatHitActionHandler = ({ source, target }) => {
    const player = target as Player;
    if (!source || !player.settings.autoRetaliateEnabled || player.interaction.active || isDying(player) || isDying(source)) {
        return;
    }
    // The flinch: a player hit while their timer is up swings back after half their weapon's rate
    const state = combatStateOf(player);
    const now = player.tickQueue.currentTick;
    const strategy = playerStrategy(player);
    if (now >= state.nextAttackTick) {
        state.nextAttackTick = now + Math.floor(strategy.speed(player) / 2);
    }
    startCombat(player, source, strategy);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:attack_npc',
    hooks: [
        { type: 'npc_interaction', options: 'attack', walkTo: false, handler: attack },
        { type: 'combat_hit', targets: 'player', sources: 'npc', handler: retaliate },
    ],
};

export default plugin;
