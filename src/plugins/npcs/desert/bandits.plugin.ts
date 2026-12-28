import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { onFightStart } from '@plugins/combat/core/combat-loop';
import { underAttackBy } from '@plugins/combat/core/combat-state';
import { setHuntRule } from '@plugins/combat/core/hunt';

/**
 * The bandits of the Kharidian desert "hate anyone that bears the symbols of Saradomin or Zamorak, and will attack anyone wearing these symbols on
 * sight" (Jagex's manual, 2706); "any god clothing other than Guthix (such as a [un]holy symbol, god cape, god book, or god armor)", and they
 * "stay aggressive even past the normal 20 minutes" (tip.it, 2006, monster 737). Everybody else they leave alone, but for one who fights another of
 * them: whoever is free within four tiles of that one joins in, in the tick he strikes back.
 *
 * "Prepare to suffer, Zamorakian scum!" is on a film of 16 March 2007 (E6c-R6xJOuI, 3:31).
 *
 * UNVERIFIED (CB-82): what they cry at Saradomin's, and from how far off they come: OSRS's of 2024 (rsprox 1757, 1862 and 559: 40 cries by 17 bandits, up to
 * 15 tiles off, as far as the
 * recorder sees). A film before 2008 of somebody walking in with a symbol on would settle both.
 * UNVERIFIED (CB-95): that they stand by one another, and what they cry then: OSRS's of 2024 (1757 from t20258 on: 247 cries, 240 of them within
 * four tiles of one who fights; he who was struck first says nothing), and 2009scape has the line as well. A film before 2008 of a fight there would settle it.
 */
const BANDITS = ['rs:bandit:1926', 'rs:bandit:1931'];

const hated = (god: string, others: string[]): string[] => [
    ...['cape', 'staff', 'mjolnir', 'full_helm', 'platebody', 'platelegs', 'plateskirt', 'kiteshield', 'banner'].map(
        item => `rs:${god}_${item}`,
    ),
    ...others,
];
const SARADOMINS = hated('saradomin', ['rs:holy_symbol', 'rs:holy_book']);
const ZAMORAKS = hated('zamorak', ['rs:unholy_symbol', 'rs:unholy_book', 'rs:zamorak_robe', 'rs:zamorak_robe:1035']);

const wearsAny = (player: Player, items: string[]): boolean => items.some(item => player.isItemEquipped(item));
const isBandit = (key: string): boolean => BANDITS.includes(key);

const HELPS_WITHIN = 4;
/** Whether another bandit, near enough to be helped, has struck at the player. */
const fightsAnother = (npc: Npc, player: Player): boolean =>
    underAttackBy(player).some(
        other =>
            isNpc(other) &&
            other !== npc &&
            isBandit(other.key) &&
            other.position.level === npc.position.level &&
            Math.max(Math.abs(other.position.x - npc.position.x), Math.abs(other.position.y - npc.position.y)) <= HELPS_WITHIN,
    );

setHuntRule(
    'desert-bandits',
    (npc, player) => !isBandit(npc.key) || wearsAny(player, SARADOMINS) || wearsAny(player, ZAMORAKS) || fightsAnother(npc, player),
);

onFightStart('desert-bandits', (attacker, target) => {
    if (!isNpc(attacker) || !isBandit(attacker.key) || !isPlayer(target)) {
        return;
    }
    if (wearsAny(target, SARADOMINS)) {
        attacker.say('Time to die, Saradominist filth!');
    } else if (wearsAny(target, ZAMORAKS)) {
        attacker.say('Prepare to suffer, Zamorakian scum!');
    } else if (!underAttackBy(attacker).includes(target)) {
        // He was not struck himself: he comes to help
        attacker.say('You picked the wrong place to start trouble!');
    }
});

export default { pluginId: 'rs:desert_bandits', hooks: [] } satisfies ContentPlugin;
