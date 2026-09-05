import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc, isPlayer } from '@engine/world/actor/util';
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
 * The attack prayers scale the attacker's accuracy, and a protection prayer against an NPC's attack takes the
 * accuracy to nothing, which is how the game makes every such swing a miss.
 */
const accuracy: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (isPlayer(attacker)) {
        multipliers.push(prayerMultiplier(attacker, combatType === 'melee' ? 'attack' : combatType));
    }
    if (isNpc(attacker) && isPlayer(defender) && protectsFrom(defender, combatType)) {
        multipliers.push(0);
    }
};

/**
 * A player's protection prayer against another player takes forty percent off the hit instead.
 */
const PROTECTION_AGAINST_PLAYERS = 0.6;

const maxHit: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (isPlayer(attacker) && combatType === 'melee') {
        multipliers.push(prayerMultiplier(attacker, 'strength'));
    }
    if (isPlayer(attacker) && isPlayer(defender) && protectsFrom(defender, combatType)) {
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
        { type: 'combat_modifier', stages: 'accuracy', handler: accuracy },
        { type: 'combat_modifier', stages: 'maxHit', handler: maxHit },
        { type: 'combat_modifier', stages: 'defence', handler: defence },
    ],
};

export default plugin;
