import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { getItemOptions } from '@engine/world/items/item';
import { isDying } from '@plugins/combat/core/combat-state';
import { drainStat } from '@plugins/combat/core/effects';
import { dealDamage } from '@plugins/combat/core/hits';

/**
 * The victims of the Broodoo, whom blows hardly hurt (no more than 3 at a time: the OSRS wiki), but what they died without does: food for the
 * pale one, a cure of poison for the green one and Relicym's balm for the yellow one (Jagex's Knowledge Base, article 1987). A dose or a
 * bite at a time; both lines, for the balm, are on film (BnpIKA5_dXQ, 13 March 2007, 0:38). The most each hurts is the wiki's, and so is the
 * experience, twice the hurt.
 *
 * UNVERIFIED (CW-106): the lines for poison's cure and for food, after the film's; the balm's most, and that all food hurts as fruit does,
 * for which Mod Ash gave 10 to 35 (18 May 2022) and nothing of the rest; and that every spell that lands takes from 1 to 3 of each level. A film or a recording of each would settle them.
 */
const PALE = 'rs:broodoo_victim:2503';
const GREEN = 'rs:broodoo_victim:2499';
const YELLOW = 'rs:broodoo_victim:2501';
const VICTIMS = [PALE, GREEN, YELLOW];
const MOST_FROM_A_BLOW = 3;
const FOOD: [least: number, most: number] = [10, 35];

interface Cure {
    victim: string;
    called: string;
    potion: string;
    most: number;
}
const CURES: Cure[] = [
    { victim: YELLOW, called: 'disease cure', potion: 'rs:relicym_s_balm', most: 30 },
    { victim: GREEN, called: 'poison cure', potion: 'rs:antipoison', most: 20 },
    { victim: GREEN, called: 'poison cure', potion: 'rs:superantipoison', most: 30 },
    { victim: GREEN, called: 'poison cure', potion: 'rs:antidote_plus', most: 40 },
    { victim: GREEN, called: 'poison cure', potion: 'rs:antidote_plus_plus', most: 50 },
];
const DOSES = [1, 2, 3, 4];
const VIAL = 'rs:vial';
const doseOf = (itemId: number): { cure: Cure; left: string } | undefined => {
    for (const cure of CURES) {
        const doses = DOSES.find(doses => gameId(`${cure.potion}_${doses}`) === itemId);
        if (doses !== undefined) {
            return { cure, left: doses === 1 ? VIAL : `${cure.potion}_${doses - 1}` };
        }
    }
    return undefined;
};
/**
 * Their spell takes from all five of a player's fighting levels at once: recorded once with every number (OSRS, capture 1858 at 19839), Attack
 * by 2, Strength and Defence by 1, Ranged and Magic by 3.
 */
const TAKEN: [least: number, most: number] = [1, 3];
const FIGHTING = ['attack', 'strength', 'defence', 'ranged', 'magic'] as const;
const weaken: combatHitActionHandler = ({ hit, source, target }) => {
    if (!source || !isNpc(source) || !VICTIMS.includes((source as Npc).key) || hit.kind !== 'hit') {
        return;
    }
    for (const skill of FIGHTING) {
        drainStat(target, skill, randomBetween(...TAKEN), 0);
    }
    (target as Player).sendMessage('You feel incredibly weakened.');
};

const isFood = (itemId: number): boolean => getItemOptions(itemId, widgets.inventory).some(option => option?.toLowerCase() === 'eat');

const offer = ({ player, npc, item }: ItemOnNpcAction): void => {
    const slot = player.inventory.findIndex(item.itemId);
    if (slot === -1 || isDying(npc)) {
        return;
    }
    const dose = doseOf(item.itemId);
    const hurt = (called: string, takes: string, damage: number, skill: 'herblore' | 'cooking'): void => {
        player.face(npc);
        player.sendMessage(`You offer the ${called} to the Broodoo Victim...`);
        player.sendMessage(takes);
        dealDamage(npc, { source: player, damage });
        player.skills.addExp(skill, 2 * damage);
    };
    if (dose?.cure.victim === npc.key) {
        player.inventory.set(slot, { itemId: gameId(dose.left), amount: 1 });
        const { called, most } = dose.cure;
        hurt(called, 'The entity snatches the potion and drinks some.', randomBetween(1, most), 'herblore');
    } else if (npc.key === PALE && isFood(item.itemId)) {
        player.removeItem(slot);
        hurt('food', 'The entity snatches the food and eats it.', randomBetween(...FOOD), 'cooking');
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_victims',
    hooks: [
        { type: 'item_on_npc', npcs: VICTIMS, walkTo: true, handler: offer },
        { type: 'combat_hit', npcs: VICTIMS, sources: 'npc', targets: 'player', handler: weaken },
        {
            type: 'combat_modifier',
            stages: 'maxHit',
            handler: ({ defender, multipliers, bonuses }) => {
                if (isNpc(defender) && VICTIMS.includes((defender as Npc).key)) {
                    multipliers.push(0);
                    bonuses.push(MOST_FROM_A_BLOW);
                }
            },
        },
    ],
};

export default plugin;
