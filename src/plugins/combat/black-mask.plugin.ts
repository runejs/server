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
import { isDying } from './core/combat-state';
import { baseLevelOf, setStat } from './core/effects';
import { SALVE_AMULET, SALVE_BONUS, salveHelpsAgainst } from './salve-amulet.plugin';

/**
 * The black mask, off a cave horror: "Firstly, they provide Attack and Strength bonuses similar to a Salve Amulet when fighting your Slayer assignment. Secondly, the masks
 * contain 10 spells that can reduce your opponent's Defence by 3-10 levels each time, regardless of whether they are your Slayer
 * assignment or another player. When the 10 spells are used, the mask and its bonuses will still remain." (Jagex's manual, 2159, 14 July 2006;
 * 15%: tip.it's cave horror, 2006.)
 *
 * UNVERIFIED (CB-81): how often a spell goes off (one blow in fifty), by how much (three levels and a fourteenth of the foe's), the line, and that the bonus does not come on top of the
 * amulet's: 2009scape's, of the game of 2009. A film of 2006 or 2007 of a charged mask at work would settle them.
 */
const CHARGES = 10;
/** By the charges left: `rs:black_mask`, `rs:black_mask:1` and on to ten. */
const MASKS = ['rs:black_mask', ...Array.from({ length: CHARGES }, (_, i) => `rs:black_mask:${i + 1}`)];
const GOES_OFF_ONE_IN = 50;
const LOWERS = { least: 3, most: 10, share: 14 };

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

const spellGoesOff: combatHitActionHandler = ({ hit, source, target }) => {
    if (!source || !isPlayer(source) || source === target || hit.recoil || !hit.combatType || isDying(target)) {
        return;
    }
    const charges = chargesWorn(source);
    if (!charges || randomBetween(1, GOES_OFF_ONE_IN) !== 1) {
        return;
    }
    source.equipment.set(equipmentIndex('head'), { itemId: gameId(MASKS[charges - 1]), amount: 1 });
    source.equipmentChanged();
    source.sendMessage(`Your black mask startles your enemy, you have ${charges - 1 || 'no'} charges left.`);
    const [has, whole] = [target.skills.defence.level, baseLevelOf(target, 'defence')];
    const lowered = Math.min(LOWERS.most, LOWERS.least + Math.floor(has / LOWERS.share));
    // Never more than one spell's worth below what it is by nature
    setStat(target, 'defence', Math.max(0, Math.min(has, Math.max(has - lowered, whole - lowered))));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:black_mask',
    hooks: [
        { type: 'combat_modifier', stages: ['accuracy', 'maxHit'], combatTypes: 'melee', handler: againstTheAssignment },
        { type: 'combat_hit', sources: 'player', handler: spellGoesOff },
    ],
};

export default plugin;
