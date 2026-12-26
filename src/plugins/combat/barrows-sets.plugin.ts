import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import { itemFamilies } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from './core/combat-state';
import { baseLevelOf, drainCurrentStat } from './core/effects';
import { npcMeleeRoll } from './core/rolls';
import { protectsFrom } from './prayer/prayers';

/**
 * The Barrows brothers' set effects, for a player wearing all four of a brother's pieces (helm, body, legs and
 * weapon), at any stage of wear but broken, and the brothers' own as they fight. 2004scape has no Barrows (they came
 * in 2005); the numbers are from research/BARROWS-SETS.md: the old RuneScape wiki through the Wayback Machine (2007
 * pages, unchanged from release in May 2005 until 2009 by the RS3 wiki's update histories), the OSRS wiki where the
 * 2007 pages give no number. Where a value rests on one source or an inference, it says so.
 */

// "A chance" in the 2007 pages; a quarter by the OSRS and RS3 wikis, the effects unchanged before 2009
export const PROC_CHANCE = 0.25;

// The graphics a proc plays on whoever it is played on, at a body's height (recorded, r227/r234)
const GUTHAN_GRAPHIC = 398;
const TORAG_GRAPHIC = 399;
const AHRIM_GRAPHIC = 400;
const KARIL_GRAPHIC = 401;
const PROC_HEIGHT = 92;

// Torag's drain: a fifth of full run energy, in hundredths of a percent
const TORAG_ENERGY = 2000;

const DHAROK = 'rs:dharok_the_wretched';
const VERAC = 'rs:verac_the_defiled';
const GUTHAN = 'rs:guthan_the_infested';
const TORAG = 'rs:torag_the_corrupted';
const KARIL = 'rs:karil_the_tainted';
const AHRIM = 'rs:ahrim_the_blighted';
const isBrother = (actor: Actor | null, key: string): boolean => actor !== null && isNpc(actor) && actor.key === key;

/** How much Strength Ahrim's own aura takes. */
const AHRIM_TAKES = 5;

/** Heard by whoever Karil's own effect is on, in the tick he shoots: 67 of 67 recorded in OSRS (20 of them of revision 227). */
const TAINTED_SHOT = 'rs:sound/tainted_shot';

/** Karil's tainted shot, his own or his set's: a fifth of the Agility they have. */
const TAINT_PERCENT = 20;

const procs = (): boolean => random() < PROC_CHANCE;

export type Brother = 'dharok' | 'guthan' | 'verac' | 'torag' | 'karil' | 'ahrim';

// Each brother's pieces, by their degrading families (data/config/item-families.json)
const SETS: Record<Brother, string[]> = {
    dharok: ['rs:dharoks_helm', 'rs:dharoks_platebody', 'rs:dharoks_platelegs', 'rs:dharoks_axe:0'],
    guthan: ['rs:guthans_helm', 'rs:guthans_platebody', 'rs:guthans_chainskirt', 'rs:guthans_warspear'],
    verac: ['rs:veracs_helm', 'rs:veracs_brassard', 'rs:veracs_plateskirt', 'rs:veracs_flail'],
    torag: ['rs:torags_helm', 'rs:torags_platebody', 'rs:torags_platelegs', 'rs:torags_hammers'],
    karil: ['rs:karils_coif', 'rs:karils_leathertop', 'rs:karils_leatherskirt', 'rs:karils_crossbow'],
    ahrim: ['rs:ahrims_hood', 'rs:ahrims_robetop', 'rs:ahrims_robeskirt', 'rs:ahrims_staff'],
};

/**
 * Whether a player wears all four of a brother's pieces, none of them broken.
 */
export const wearsSet = (actor: Actor, brother: Brother): boolean => {
    if (!isPlayer(actor)) {
        return false;
    }
    const worn = new Set(
        actor.equipment.items.flatMap(item =>
            item && !itemFamilies.isBroken(item.itemId) ? [itemFamilies.familyOf(item.itemId)?.key ?? ''] : [],
        ),
    );
    return SETS[brother].every(key => worn.has(key));
};

/**
 * Dharok's: the lower the wearer's hitpoints, the harder they hit in melee, their maximum raised by the share of
 * their hitpoints lost times the share of a hundred their hitpoints level is (at 99, nearly doubled near death).
 */
export const dharokMultiplier = (hitpointsLevel: number, hitpoints: number): number => {
    const lost = Math.max(0, hitpointsLevel - hitpoints);
    return 1 + (lost / 100) * (hitpointsLevel / 100);
};

// Dharok himself too: hurt, he hits harder by the same rule (his recorded max, 58, at nearly no hitpoints)
const dharok: combatModifierActionHandler = action => {
    const { attacker } = action;
    if (wearsSet(attacker, 'dharok')) {
        action.multipliers.push(dharokMultiplier(baseLevelOf(attacker, 'hitpoints'), hitpointsOf(attacker)));
    } else if (isBrother(attacker, DHAROK)) {
        action.multipliers.push(dharokMultiplier(maxHitpointsOf(attacker), hitpointsOf(attacker)));
    }
};

/**
 * Verac's: a quarter of the wearer's melee blows go through defence and any protection prayer (the 2007 pages:
 * "ignoring any armour and prayers"; it broke through the Kalphite Queen's). Verac himself the same: recorded, a
 * player on Protect from Melee took damage from 24 of his 115 blows, against 5-9% for his brothers. OSRS's extra point
 * of damage against monsters is not in the 2007 pages, so it is not written.
 */
const verac: combatModifierActionHandler = action => {
    if ((wearsSet(action.attacker, 'verac') || isBrother(action.attacker, VERAC)) && procs()) {
        action.throughDefence = true;
    }
};

/**
 * A proc after a blow that did damage (an inference: the 2007 pages say only "a chance" of each), its graphic on
 * whoever it is played on.
 *
 * UNVERIFIED (MR-4): the three inferences here: only a blow that does damage has its effect, Guthan's set heals to the
 * hitpoints level and no further, and Guthan heals through a prayer by a fresh roll. OSRS recordings of the sets, or a
 * page of 2006 that says more than "a chance", would settle them.
 */
export const barrowsHitEffects: combatHitActionHandler = ({ hit, source, target }) => {
    if (!source || hit.recoil) {
        return;
    }
    const combatType = hit.combatType;
    // Guthan's: heals the wearer by the damage, to no more than their hitpoints level (over it needed the amulet of
    // the damned, after 2007: an inference). Guthan himself heals by what his blow would have done, a protection
    // prayer or not (the 2007 page); a blow the prayer stopped is rolled again up to his max for it (an inference)
    if (combatType === 'melee' && wearsSet(source, 'guthan') && hit.damage > 0 && procs()) {
        setHitpoints(source, Math.min(maxHitpointsOf(source), hitpointsOf(source) + hit.damage));
        target.playGraphics({ id: GUTHAN_GRAPHIC, height: PROC_HEIGHT });
        return;
    }
    if (isBrother(source, GUTHAN) && procs()) {
        const blocked = hit.damage === 0 && isPlayer(target) && protectsFrom(target, 'melee');
        const healed = blocked && isNpc(source) ? randomBetween(0, npcMeleeRoll(source).maxHit) : hit.damage;
        if (healed > 0) {
            setHitpoints(source, Math.min(maxHitpointsOf(source), hitpointsOf(source) + healed));
            target.playGraphics({ id: GUTHAN_GRAPHIC, height: PROC_HEIGHT });
        }
        return;
    }
    if (hit.damage <= 0) {
        return;
    }
    // Torag's, and Torag himself: a player struck loses a fifth of full run energy
    if (combatType === 'melee' && (wearsSet(source, 'torag') || isBrother(source, TORAG)) && isPlayer(target) && procs()) {
        target.setRunEnergy(Math.max(0, target.runEnergy - TORAG_ENERGY));
        target.playGraphics({ id: TORAG_GRAPHIC, height: PROC_HEIGHT });
        return;
    }
    // Karil's: a player struck loses a fifth of their agility (the 2007 page)
    if (combatType === 'ranged' && wearsSet(source, 'karil') && isPlayer(target) && procs()) {
        drainCurrentStat(target, 'agility', 0, TAINT_PERCENT);
        target.playGraphics({ id: KARIL_GRAPHIC, height: PROC_HEIGHT });
        return;
    }
    // Ahrim's, in 2006: the target's strength lowered by a tenth (the 2007 page, the only source; OSRS lowers it by
    // five levels, and neither touches magic)
    if (combatType === 'magic' && wearsSet(source, 'ahrim') && procs()) {
        drainCurrentStat(target, 'strength', 0, 10);
        target.playGraphics({ id: AHRIM_GRAPHIC, height: PROC_HEIGHT });
    }
};

/**
 * Ahrim and Karil themselves: a quarter of their blows that get through the player's defence lower a stat, in the tick they attack
 * and whether a prayer stops the blow or not ("Ahrim, Verac and Karil's passive abilities can hit through prayer", Jagex's manual,
 * article 1977, 11 December 2006). Recorded in OSRS 64 times: Ahrim's Fire Wave takes 5 Strength, his curses nothing more than
 * theirs, and Karil's shot a fifth of the Agility the player has; with no prayer on, 23 of 80 blows that hurt had it and none of
 * 61 that missed.
 *
 * UNVERIFIED (CB-49): that Ahrim himself took 5 in 2006. The manual says only that he "can lower your strength level", and the page
 * of 2007 on his set, a tenth. A film of 2005-07 with the Strength of a player he strikes would settle it.
 */
export const brothersWeaken: combatModifierActionHandler = action => {
    const { attacker, defender, combatType, spell } = action;
    if (!isPlayer(defender)) {
        return;
    }
    if (isBrother(attacker, KARIL) && combatType === 'ranged' && procs()) {
        drainCurrentStat(defender, 'agility', 0, TAINT_PERCENT);
        action.shows = { id: KARIL_GRAPHIC, delay: 0, height: PROC_HEIGHT };
        defender.playSound(TAINTED_SHOT);
    } else if (isBrother(attacker, AHRIM) && spell === 'rs:fire_wave' && procs()) {
        drainCurrentStat(defender, 'strength', AHRIM_TAKES, 0);
        // In place of the wave's own impact, in all 30 recorded where the tick shows both
        action.shows = { id: AHRIM_GRAPHIC, delay: 0, height: PROC_HEIGHT };
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:barrows_sets',
    hooks: [
        { type: 'combat_modifier', stages: 'maxHit', combatTypes: 'melee', handler: dharok },
        { type: 'combat_modifier', stages: 'accuracy', combatTypes: 'melee', handler: verac },
        { type: 'combat_modifier', stages: 'beatsDefence', combatTypes: ['ranged', 'magic'], handler: brothersWeaken },
        { type: 'combat_hit', handler: barrowsHitEffects },
    ],
};

export default plugin;
