import { findNpc } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { combatStateOf, hitpointsOf, maxHitpointsOf, setHitpoints } from './core/combat-state';
import { ANTI_DRAGON_SHIELD, antifireActive } from './core/dragonfire';
import { drainCurrentStat, setStat } from './core/effects';
import { queueHit } from './core/hits';
import { npcDetailsOf } from './core/npc-details';
import { BOLT, playerShotTicks } from './core/projectiles';
import { distanceToFootprint } from './core/reach';
import type { MeleeRoll } from './core/rolls';
import { type ShotEffect, setShotEffect } from './core/shot-effects';
import { protectsFrom } from './prayer/prayers';

/**
 * The ten enchanted bolts (31 July 2006). What each does is Jagex's own table (the manual, 2142 of 13 December and 2733 of 25 August 2006), quoted at each.
 * The graphics and sounds are the cache's, by Jagex's names for them, and nine of the ten pairs are 2009scape's too.
 *
 * UNVERIFIED (CB-80): how often each works, and by how much. Jagex gives no number; these are Old School's of today, by way of tsps's page on them, which has them from
 * the OSRS wiki and its damage calculator. Nor which sound is the diamond's: 2913 (crossbow_diamond, so tsps and 2009scape) or 2910 (armour_piercing). Nor that the jade
 * spares monsters, as in Old School, where Jagex says "only works on other players" of the topaz and the sapphire but not of it; nor how one lies on the
 * ground. Films of 2006 or 2007 with some hundred bolts of a kind would settle the first, one of a jade bolt at work the others.
 */
interface Chance {
    monster: number;
    player: number;
}
interface Bolt {
    key: string;
    graphic: number;
    sound: number;
    heardAround?: number;
    chance: Chance;
    /** What it does to this target, or undefined where it can do nothing to them. */
    works: (archer: Player, target: Actor) => Omit<ShotEffect, 'graphic' | 'sound' | 'heardAround'> | undefined;
}

const NEVER = 0;
const rangedOf = (player: Player): number => player.skills.ranged.level;
const share = (whole: number, percent: number): number => Math.floor((whole * percent) / 100);

const harderBy =
    (extra: number) =>
    (plain: MeleeRoll): MeleeRoll => ({ ...plain, minHit: (plain.minHit ?? 0) + extra, maxHit: plain.maxHit + extra });
const hitsUpTo =
    (percent: number) =>
    (plain: MeleeRoll): MeleeRoll => ({ ...plain, maxHit: share(plain.maxHit, percent) });

/** "Some type of fiery beast such as a dragon": the names of those OSRS marks as fiery or a dragon, and Elvarg, who is one. */
const FIERY_BEAST = /dragon$|^(elvarg|fire giant|fire elemental|pyrefiend|skeletal wyvern)$/i;
const isFieryBeast = (target: Actor): boolean => isNpc(target) && FIERY_BEAST.test(findNpc(target.key)?.name ?? '');

const FIERY_GARMENTS = [
    'rs:fire_cape',
    'rs:staff_of_fire',
    'rs:fire_battlestaff',
    'rs:mystic_fire_staff',
    'rs:lava_battlestaff',
    'rs:mystic_lava_staff',
];
const WATER_STAVES = ['rs:staff_of_water', 'rs:water_battlestaff', 'rs:mystic_water_staff', 'rs:mud_battlestaff', 'rs:mystic_mud_staff'];
const wearsAny = (target: Actor, items: string[]): boolean => isPlayer(target) && items.some(item => target.isItemEquipped(item));

const safeFromDragonfire = (target: Actor): boolean =>
    isPlayer(target) && (target.isItemEquipped(ANTI_DRAGON_SHIELD) || antifireActive(target) || protectsFrom(target, 'magic'));

/** An opponent's Agility against being knocked down: none of it helps at level 1, and all of it from the nineties on. */
const keepsTheirFeet = (target: Player): boolean => random() * 100 < -16 + (126 * (target.skills.agility.level - 1)) / 98;
const LIES_TICKS = 8;

const RUBY = { costs: 10, takes: 20 };
const EMERALD_SEVERITY = 25;
const ONYX_HEALS = 25;

const BOLTS: Bolt[] = [
    {
        // "Chance of a lightning bolt striking your opponent and causing extra damage."
        key: 'rs:opal_bolts_e',
        graphic: 749,
        sound: 2918,
        // Four of four recorded, at a dummy in Lumbridge; the ruby's and the onyx's the archer hears alone
        heardAround: 2,
        chance: { monster: 0.05, player: 0.05 },
        works: archer => ({ strikesHome: true, roll: harderBy(Math.floor(rangedOf(archer) / 10)) }),
    },
    {
        // "Chance of knocking your opponent to the ground; agile opponents may resist this."
        key: 'rs:jade_bolt',
        graphic: 755,
        sound: 2916,
        chance: { monster: NEVER, player: 0.06 },
        works: (_, target) =>
            isPlayer(target) && !protectsFrom(target, 'magic') && !keepsTheirFeet(target)
                ? {
                      strikesHome: true,
                      landed: () => {
                          target.freeze(LIES_TICKS);
                          const state = combatStateOf(target);
                          state.nextAttackTick = Math.max(state.nextAttackTick, target.tickQueue.currentTick + LIES_TICKS);
                      },
                  }
                : undefined,
    },
    {
        // "Chance of a mighty bolt of water crashing down upon your opponent. This is negated by opponents wielding water staves, but is
        // increased against fiery opponents and those wearing certain fiery garments."
        key: 'rs:pearl_bolts_e',
        graphic: 750,
        sound: 2920,
        chance: { monster: 0.06, player: 0.06 },
        works: (archer, target) =>
            wearsAny(target, WATER_STAVES)
                ? undefined
                : {
                      strikesHome: true,
                      roll: harderBy(Math.floor(rangedOf(archer) / (isFieryBeast(target) || wearsAny(target, FIERY_GARMENTS) ? 15 : 20))),
                  },
    },
    {
        // "Chance of lowering your opponent's Magic level. Only works on other players."
        key: 'rs:topaz_bolts_e',
        graphic: 757,
        sound: 2914,
        chance: { monster: NEVER, player: 0.04 },
        works: (_, target) => ({ strikesHome: true, landed: () => drainCurrentStat(target, 'magic', 1, 0) }),
    },
    {
        // "Chance of lowering your opponent's Prayer points and giving part of them to you. Only works on other players."
        key: 'rs:sapphire_bolts_e',
        graphic: 751,
        sound: 2912,
        chance: { monster: NEVER, player: 0.05 },
        works: (archer, target) => ({
            landed: () => {
                const taken = Math.min(target.skills.prayer.level, Math.floor(rangedOf(archer) / 20));
                const [most, has] = [archer.skills.getLevelForExp(archer.skills.prayer.exp), archer.skills.prayer.level];
                drainCurrentStat(target, 'prayer', taken, 0);
                setStat(archer, 'prayer', Math.max(has, Math.min(most, has + Math.floor(taken / 2))));
            },
        }),
    },
    {
        // "Bolts count as being poisoned, with an increased chance of poisoning your opponent."
        key: 'rs:emerald_bolts_e',
        graphic: 752,
        sound: 2919,
        chance: { monster: 0.55, player: 0.54 },
        works: () => ({ poison: EMERALD_SEVERITY }),
    },
    {
        // "Chance of losing 10% of your Hitpoints to remove 20% of your opponent's. Does not work if you can't spare the Hitpoints."
        key: 'rs:ruby_bolts_e',
        graphic: 754,
        sound: 2911,
        chance: { monster: 0.06, player: 0.11 },
        works: (archer, target) => {
            const [costs, takes] = [share(hitpointsOf(archer), RUBY.costs), share(hitpointsOf(target), RUBY.takes)];
            if (costs < 1) {
                return undefined;
            }
            // Both blows land in one tick (recorded)
            const delay = playerShotTicks(BOLT, distanceToFootprint(archer, target));
            return {
                strikesHome: true,
                roll: plain => {
                    queueHit(archer, { source: null, damage: costs, kind: 'hit', delay });
                    return { ...plain, minHit: takes, maxHit: takes };
                },
            };
        },
    },
    {
        // "Chance of negating a sizeable portion of your opponent's defence against Ranged attacks."
        key: 'rs:diamond_bolts_e',
        graphic: 758,
        sound: 2913,
        chance: { monster: 0.1, player: 0.05 },
        works: () => ({ strikesHome: true, roll: hitsUpTo(115) }),
    },
    {
        // "Chance of inflicting a dragon's breath hit against your opponent, unless they have an anti-dragonbreath shield, or are some type of
        // fiery beast such as a dragon."
        key: 'rs:dragon_bolts_e',
        graphic: 756,
        sound: 2915,
        chance: { monster: 0.06, player: 0.06 },
        works: (archer, target) =>
            isFieryBeast(target) || safeFromDragonfire(target) ? undefined : { roll: harderBy(Math.floor(rangedOf(archer) / 5)) },
    },
    {
        // "Chance of doing extra damage and healing a small amount. Does not work on undead, as they have no life to leech."
        key: 'rs:onyx_bolts_e',
        graphic: 753,
        sound: 2917,
        chance: { monster: 0.11, player: 0.1 },
        works: (archer, target) =>
            isNpc(target) && npcDetailsOf(target)?.combat?.undead
                ? undefined
                : {
                      roll: hitsUpTo(120),
                      landed: damage => {
                          const has = hitpointsOf(archer);
                          setHitpoints(archer, Math.max(has, Math.min(maxHitpointsOf(archer), has + share(damage, ONYX_HEALS))));
                      },
                  },
    },
];

for (const { key, graphic, sound, heardAround, chance, works } of BOLTS) {
    setShotEffect(key, (archer, target) => {
        if (random() >= (isPlayer(target) ? chance.player : chance.monster)) {
            return undefined;
        }
        const effect = works(archer, target);
        return effect && { graphic, sound, heardAround, ...effect };
    });
}

export default { pluginId: 'rs:enchanted_bolts', hooks: [] } satisfies ContentPlugin;
