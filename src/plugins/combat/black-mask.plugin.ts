import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { countsFor, currentTask } from '@plugins/skills/slayer/slayer';
import { hitpointsOf, maxHitpointsOf } from './core/combat-state';
import { baseLevelOf, setStat } from './core/effects';
import { playerMagicRoll, strikesHome } from './core/rolls';
import { SALVE_AMULET, SALVE_BONUS, salveHelpsAgainst } from './salve-amulet.plugin';

/**
 * The black mask, off a cave horror: "Firstly, they provide Attack and Strength bonuses similar to a Salve Amulet when fighting your Slayer assignment. Secondly, the masks
 * contain 10 spells that can reduce your opponent's Defence by 3-10 levels each time, regardless of whether they are your Slayer
 * assignment or another player. When the 10 spells are used, the mask and its bonuses will still remain." (Jagex's manual, 2159, 14 July 2006;
 * 15%: tip.it's cave horror, 2006.)
 *
 * When a spell goes off is Jagex's own (Mod Ash, 9 June 2020 and 17 January 2023, on Old School's wiki, whose page knows of no change to it): as a foe
 * within ten tiles attacks, one time in ten, while it has half its hitpoints or more and its Defence is not lowered already. The charge is spent; then
 * the wearer's Magic is rolled against the foe's, and on a success it loses two levels and seven in the hundred.
 *
 * The bonus "can't be added to the effect of a Salve amulet against undead Slayer tasks" (RuneScape's wiki, 4 July 2007).
 *
 * UNVERIFIED (CB-81): that the spells went off so before August 2007 (RuneScape's wiki of 9 November 2006: "completely at random"); that another player's
 * blow sets one off by the same rule; the line, which is 2009scape's, and that it is said when the roll fails too. A film of 2006 or 2007 of a charged mask
 * at work would settle them.
 */
const CHARGES = 10;
/** By the charges left: `rs:black_mask`, `rs:black_mask:1` and on to ten. */
const MASKS = ['rs:black_mask', ...Array.from({ length: CHARGES }, (_, i) => `rs:black_mask:${i + 1}`)];
const GOES_OFF_ONE_IN = 10;
const REACHES = 10;
/** Between the three and the ten levels of Jagex's manual. */
const LOWERS = { least: 3, most: 10, constant: 2, percent: 7 };

/** The charges left in the mask the player wears; undefined without one. */
const chargesWorn = (player: Player): number | undefined => {
    const worn = player.getEquippedItem('head')?.itemId;
    const charges = worn === undefined ? -1 : MASKS.findIndex(mask => gameId(mask) === worn);
    return charges < 0 ? undefined : charges;
};

const isAssigned = (player: Player, target: Actor): boolean => {
    const task = currentTask(player);
    return task !== null && isNpc(target) && countsFor(task.task, target.key);
};

const againstTheAssignment: combatModifierActionHandler = ({ attacker, defender, multipliers }) => {
    if (
        isPlayer(attacker) &&
        chargesWorn(attacker) !== undefined &&
        isAssigned(attacker, defender) &&
        !(attacker.isItemEquipped(SALVE_AMULET) && salveHelpsAgainst(defender))
    ) {
        multipliers.push(SALVE_BONUS);
    }
};

const mayBeStartled = (foe: Actor, wearer: Player): boolean =>
    hitpointsOf(foe) * 2 >= maxHitpointsOf(foe) &&
    foe.skills.defence.level >= baseLevelOf(foe, 'defence') &&
    foe.position.withinInteractionDistance(wearer.position, REACHES);

const spellGoesOff: combatHitActionHandler = async ({ hit, source: foe, target: wearer }) => {
    if (!foe || !isPlayer(wearer) || foe === wearer || hit.recoil || !hit.combatType || hitpointsOf(wearer) === 0) {
        return;
    }
    const charges = chargesWorn(wearer);
    if (!charges || !mayBeStartled(foe, wearer) || randomBetween(1, GOES_OFF_ONE_IN) !== 1) {
        return;
    }
    wearer.equipment.set(equipmentIndex('head'), { itemId: gameId(MASKS[charges - 1]), amount: 1 });
    wearer.equipmentChanged();
    wearer.sendMessage(`Your black mask startles your enemy, you have ${charges - 1 || 'no'} charges left.`);
    if (await strikesHome(wearer, foe, playerMagicRoll(wearer, 0), 'magic')) {
        const { level } = foe.skills.defence;
        const lowered = LOWERS.constant + Math.floor((level * LOWERS.percent) / 100);
        setStat(foe, 'defence', Math.max(0, level - Math.min(LOWERS.most, Math.max(LOWERS.least, lowered))));
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:black_mask',
    hooks: [
        { type: 'combat_modifier', stages: ['accuracy', 'maxHit'], combatTypes: 'melee', handler: againstTheAssignment },
        { type: 'combat_hit', targets: 'player', handler: spellGoesOff },
    ],
};

export default plugin;
