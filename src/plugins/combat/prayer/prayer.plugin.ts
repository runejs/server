import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hitpointsOf } from '../core/combat-state';
import { npcDetailsOf } from '../core/npc-details';
import { redeem, retribute, smite } from './overheads';
import { PRAYER_WIDGET, deactivateAllPrayers, prayerByButton, prayerMultiplier, prayers, protectsFrom, togglePrayer } from './prayers';

/**
 * A click on the prayer tab.
 */
const onPrayerButton: buttonActionHandler = ({ player, buttonId }) => {
    const prayer = prayerByButton(buttonId);
    if (prayer) {
        togglePrayer(player, prayer);
    }
};

/**
 * Nothing is praying at login; the tab is told so.
 */
const onLogin: playerInitActionHandler = ({ player }) => {
    for (const prayer of prayers) {
        player.outgoingPackets.updateClientConfig(prayer.varp, 0);
    }
};

const onDeath: playerDeathActionHandler = ({ player }) => {
    deactivateAllPrayers(player);
};

/**
 * The effects that ride on a landed hit: the attacker's Smite on the struck player's prayer, the struck player's
 * Redemption when the hit leaves them low, and their Retribution when it leaves them nothing. Retribution runs
 * here rather than at the respawn because the hit is where the attackers are still known: the respawn wipes
 * them, and the death takes its ticks first.
 */
const onHit: combatHitActionHandler = ({ hit, source, target }) => {
    smite(source, target, hit.damage);
    redeem(target);
    if (isPlayer(target) && hitpointsOf(target) === 0) {
        retribute(target);
    }
};

/**
 * The attack prayers scale the attacker's accuracy, and a protection prayer against an NPC's attack takes the
 * accuracy to nothing, which is how the game makes every such swing a miss, but for the few NPCs that hit through it.
 */
const accuracy: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (isPlayer(attacker)) {
        multipliers.push(prayerMultiplier(attacker, combatType === 'melee' ? 'attack' : combatType));
    }
    const pierces = isNpc(attacker) && npcDetailsOf(attacker)?.combat?.ignoresProtectionPrayers;
    if (isNpc(attacker) && !pierces && isPlayer(defender) && protectsFrom(defender, combatType)) {
        multipliers.push(0);
    }
};

/**
 * A player's protection prayer against another player takes half off the hit instead: "50% Damage reduction from player" attacks, says
 * Jagex's manual of each of the three (article 1696, 5 December 2006; 2167, 2 November 2006), as does the RuneScape wiki of 24 November.
 *
 * UNVERIFIED (CB-39): OSRS and Lost City 377 have 40%. Hits on film before 2007, on a praying player of known gear, would settle it.
 */
const PROTECTION_AGAINST_PLAYERS = 0.5;

const maxHit: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers, throughDefence }) => {
    if (isPlayer(attacker) && combatType === 'melee') {
        multipliers.push(prayerMultiplier(attacker, 'strength'));
    }
    // A blow through defence (Verac's) is not lessened by a protection prayer either
    if (isPlayer(attacker) && isPlayer(defender) && protectsFrom(defender, combatType) && !throughDefence) {
        multipliers.push(PROTECTION_AGAINST_PLAYERS);
    }
};

const defence: combatModifierActionHandler = ({ defender, multipliers }) => {
    if (isPlayer(defender)) {
        multipliers.push(prayerMultiplier(defender, 'defence'));
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:prayer',
    hooks: [
        { type: 'button', widgetIds: [PRAYER_WIDGET], buttonIds: prayers.map(prayer => prayer.button), handler: onPrayerButton },
        { type: 'player_init', handler: onLogin },
        { type: 'player_death', handler: onDeath },
        { type: 'combat_hit', handler: onHit },
        { type: 'combat_modifier', stages: 'accuracy', handler: accuracy },
        { type: 'combat_modifier', stages: 'maxHit', handler: maxHit },
        { type: 'combat_modifier', stages: 'defence', handler: defence },
    ],
};

export default plugin;
