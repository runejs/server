import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { attackRefused } from './core/attack-rules';
import { isAutocasting } from './core/autocast';
import { startCombat } from './core/combat-loop';
import { combatStateOf, flinchTicks, isDying } from './core/combat-state';
import { npcDetailsOf } from './core/npc-details';
import { mayAttackNpc, wieldsRequiredWeapon } from './core/npc-rules';
import { playerStrategy } from './core/strategies/player';
import { isWalkingOn } from './core/walking-on';

const lacksWeapon = (player: Player, npc: Actor): boolean => {
    const requirement = isNpc(npc) ? npcDetailsOf(npc)?.combat?.attackRequires : undefined;
    return !!requirement && !wieldsRequiredWeapon(player, requirement);
};

/**
 * The Attack option on an NPC: the player fights it with whatever they wield. One that only a certain weapon can touch they go up to first,
 * and are told of it there: Delrith clicked from eight tiles off, and "I'd better wield Silverlight first." as they stand beside him (OSRS
 * recording 1843, t10139 to t10143).
 */
const attack: npcInteractionActionHandler = ({ player, npc }) => {
    const start = (): void => {
        if (!attackRefused(player, npc, isAutocasting(player) ? 'magic' : 'other') && mayAttackNpc(player, npc)) {
            startCombat(player, npc, playerStrategy(player));
        }
    };
    if (!lacksWeapon(player, npc)) {
        start();
        return;
    }
    const { reach, approach } = playerStrategy(player);
    player.interact({
        target: { kind: 'actor', actor: npc },
        arriveDelay: false,
        reach: actor => reach(actor, npc),
        approach: actor => approach?.(actor, npc) ?? [],
        run: start,
    });
};

/**
 * Auto-retaliate: a player hit by an NPC while doing nothing else, and going nowhere, fights back.
 */
const retaliate: combatHitActionHandler = ({ hit, source, target }) => {
    const player = target as Player;
    if (!source || !player.settings.autoRetaliateEnabled || player.interaction.active || isDying(player) || isDying(source)) {
        return;
    }
    if (isWalkingOn(player) || hit.unnoticed) {
        return;
    }
    // A creature that only one weapon can touch is not fought back without it
    if (lacksWeapon(player, source)) {
        return;
    }
    if (attackRefused(player, source, isAutocasting(player) ? 'magic' : 'other', 'unasked')) {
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
        // "Fight" is the bosses' attack option (General Graardor and his sergeants), "Shoot" the target's under the desert
        { type: 'npc_interaction', options: ['attack', 'fight', 'shoot'], walkTo: false, handler: attack },
        { type: 'combat_hit', targets: 'player', sources: 'npc', handler: retaliate },
    ],
};

export default plugin;
