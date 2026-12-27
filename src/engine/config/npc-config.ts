import type { QuestRequirement } from '@engine/action/hook/action-hook';
import type { AttackType, CombatType } from '@engine/action/pipe/combat-modifier.action';
import { type NpcDefinition, npcConfigFromDefinition } from '@engine/cache/npc-codec';
import { type CacheRef, type RefResolver, nativeRefsOnly, refKeys } from '@engine/config/cache-refs';
import type { DefensiveBonuses } from '@engine/config/item-config';
import { type NpcCacheBlock, npcDefinitionFromBlock } from '@engine/config/npc-cache-config';
import type { NpcRegistry } from '@engine/config/npc-registry';
import {
    PROJECTILE_DISTANCES,
    PROJECTILE_ORIGINS,
    type ProjectileDistance,
    type ProjectileOrigin,
    type ProjectileProfile,
    type ProjectileProfileConfig,
    projectileProfileProblems,
    translateProjectileProfile,
} from '@engine/config/projectile-profiles';
import { type ModSource, definedKeyProblem, namedKeyProblem } from '@engine/mods/content';
import { ModError } from '@engine/mods/manifest';
import type { MoveRestrict } from '@engine/world/map/move-restrict';
import { FARTHEST_HEARD, LATEST_BEGUN } from '@engine/world/sound/placed-sound';
import { logger } from '@runejs/common';
import { loadConfigurationFiles } from '@runejs/common/fs';
import { NpcConfig } from '@runejs/filestore';
import _ from 'lodash';

export interface NpcSkills {
    [key: string]: number;
}

export interface OffensiveStats {
    speed?: number;
    attack?: number;
    strength?: number;
    magic?: number;
    magicStrength?: number;
    ranged?: number;
    rangedStrength?: number;
}

export interface NpcCombatAnimations {
    attack?: number | number[];
    defend?: number;
    death?: number;
}

/** Combat animations as a config writes them: a 435 sequence's number or a key (cache-refs). */
export interface NpcCombatAnimationRefs {
    attack?: CacheRef | CacheRef[];
    defend?: CacheRef;
    death?: CacheRef;
}

export interface DropTable {
    /** The item dropped; a drop names this, a shared {@link table} or a {@link maker}. */
    itemKey?: string;
    /** What content makes the item when this drop lands, by the name it goes by (setDropMaker): one that depends on the killer. */
    maker?: string;
    /**
     * A shared table (data/config/drop-tables.json, as the herb or gem table) rolled when this drop lands, giving
     * whatever it gives in place of an item.
     */
    table?: string;
    frequency: string;
    amount?: number;
    amountMax?: number;
    questRequirement?: QuestRequirement;
    /** A quest item dropped only to a killer who has none carried or banked. */
    unlessHeld?: boolean;
    /** Dropped only to a killer above ground, or only to one below it, in the dungeons north of it on the map. */
    ground?: 'above' | 'below';
    /**
     * Drops sharing a group are one roll among them, at most one dropping (a main table, as OSRS's 1 in 127 parts);
     * a drop without one is rolled on its own, as always and tertiary drops are.
     */
    group?: string;
}

export interface NpcPresetConfiguration {
    [key: string]: NpcServerConfig;
}

/**
 * How an NPC fights, as written in its config. Every field is optional; the defaults describe a passive melee
 * NPC that fights back when hit.
 */
/**
 * Weapons a fight with an NPC depends on: one of `weapons` (item keys) must be wielded. `message` is what the
 * player is told when none is, and `carried_message` what they are told when one is in their pack instead.
 */
export interface NpcWeaponRequirement {
    weapons: string[];
    message?: string;
    carried_message?: string;
}

/**
 * One of the ways an NPC that fights more than one way attacks: what the combat block's own `type`, `attack_type`,
 * `attack_range`, `spell`, `projectile` and `ammunition` say for an NPC with one way, an `animation` of its own
 * (the NPC's attack animations otherwise), and a `weight` among the others that can reach (1 when unset).
 */
/** A shot's graphics: the one over the NPC as it shoots and the one that flies, spot anims by number or key. */
export interface NpcProjectileRef {
    launch?: CacheRef;
    /** The graphic that flies; a spell's own when the attack casts one. */
    travel?: CacheRef;
    /**
     * How it flies: a profile's key (`arrow`, `thrown`, `spell`, `dragonfire`) or every value of one
     * (projectile-profiles.ts, which also says how each maps onto the 435 packet). The attack's default when unset.
     */
    profile?: string | ProjectileProfileConfig;
}

/** A rectangle of tiles on the NPC's level: an area attack's room. */
export interface NpcAttackArea {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface NpcAttackServerConfig {
    type: CombatType;
    attack_type?: AttackType;
    attack_range?: number;
    spell?: string;
    projectile?: NpcProjectileRef;
    /** The graphic on the target as the attack lands (a spot anim by number or key). */
    impact?: CacheRef;
    /** How high over the target's feet the impact plays: 0 for one on the ground (Graardor's ice), a body's height by default. */
    impact_height?: number;
    /** The graphic on the target when the attack misses (85, the splash), where `impact` plays on a hit. */
    miss_impact?: CacheRef;
    /**
     * The sound the target hears as this attack is made, in place of the NPC's `sounds.attack` (Graardor's punch on his
     * melee only, none with his smash), by number or key.
     */
    sound?: CacheRef;
    /**
     * How far around the NPC, in tiles, everyone hears that sound, fading with distance, in place of the target alone: ten
     * for Steelwill's cast and Grimspike's axe, as recorded.
     */
    sound_radius?: number;
    /** How long after the attack's tick the client plays that sound, in its cycles of 20 ms (Tok-Xil's spines). */
    sound_delay?: number;
    /** The sound the target hears when the attack misses, as it lands (227, the spell fail, for Graardor's rock), by number or key. */
    miss_sound?: CacheRef;
    ammunition?: string;
    /** The NPC's animation for this attack, by number (the 435's) or a mod's key. */
    animation?: CacheRef;
    weight?: number;
    /**
     * A ranged or magic attack that lands on every player within this many tiles of the NPC, or within a rectangle
     * of tiles on its level (Graardor's smash, on everyone in his room).
     */
    area?: number | NpcAttackArea;
    /**
     * The attack's own max hit: a ranged attack's replaces what its ranged level and bonus make, a spell's what the
     * spell's is; a magic attack without a spell hits up to it.
     */
    max_hit?: number;
    /** The least a successful hit does (Graardor's smash, 15 to 35): damage is rolled evenly between the two. */
    min_hit?: number;
    /**
     * The stats a magic attack of its own (no spell) lowers when it lands, each by a constant plus a percentage of
     * the target's base level, as a curse does (the skeleton mage's rot: attack, strength and defence by 5%). Without
     * a max hit it does no damage. It is not made while any of them is already lowered: the NPC attacks another way.
     */
    drains?: NpcStatDrain[];
    /** The sound the target hears when the attack hits, as it lands, by number or key. */
    impact_sound?: CacheRef;
    /** How far around the target, in tiles, everyone hears the hit or the miss, in place of the target alone. */
    impact_sound_radius?: number;
    /** What the NPC says as it makes the attack ("I infect your body with rot..."). */
    say?: string;
    /**
     * The nearest, in tiles, the attack is made from: a target nearer is attacked another way (Nezikchened casts only
     * at a player more than a tile away, and slashes one beside him).
     */
    min_range?: number;
    /** What becomes of a curse, or of `drains`, on a target whose stat is lowered already: see NpcCurseHabit. */
    when_lowered?: NpcCurseHabit;
    /**
     * It strikes in the tick it is made, and the target shows only what it takes: no splash, and no nought (the zap of the
     * Monks of Zamorak).
     */
    at_once?: boolean;
    /** A magic attack made as a blow is: it strikes in the tick, and the target blocks and shows a nought where it misses (a TzHaar-Mej's fire beside him). */
    as_a_blow?: boolean;
    /** What a player struck at hand to hand does as it comes, hit or miss, in place of their block (a cave horror's howl: hands over their ears). */
    target_animation?: number;
    /** How many ticks a magic attack of its own (no spell) holds the target's feet when it lands. */
    freeze?: number;
    /** What the NPC casts in the same turn as this blow, by this chance (the catablepon's breath with its bite). */
    along?: NpcAttackServerConfig & { chance: number };
}

/**
 * What an NPC does with a curse whose stat is lowered already: it `holds` it back and attacks another way (when unset; the dark
 * wizards, as recorded), casts it and `splashes` (Ahrim, 34 of 34), casts it and it `lands` but lowers nothing more (the chaos
 * druid, whose spell holds as well), or casts it and it `stacks` (the catablepon).
 */
export type NpcCurseHabit = 'holds' | 'splashes' | 'lands' | 'stacks';

/** A stat an attack lowers: by `constant` plus `percent` of the target's base level. */
export interface NpcStatDrain {
    skill: 'attack' | 'strength' | 'defence' | 'ranged' | 'magic' | 'prayer';
    constant: number;
    percent: number;
    /** What a player is told of it, when it is not "You feel weakened." */
    line?: string;
}

export interface NpcAttackConfig {
    type: CombatType;
    attackType: AttackType;
    attackRange: number;
    spell?: string;
    projectile?: { launch?: number; travel?: number; profile?: ProjectileProfile };
    impact?: number;
    impactHeight?: number;
    missImpact?: number;
    /** The sound as the attack is made, in place of the NPC's attack sound. */
    sound?: number;
    soundRadius?: number;
    soundDelay?: number;
    missSound?: number;
    ammunition?: string;
    animation?: number;
    weight: number;
    area?: number | NpcAttackArea;
    maxHit?: number;
    minHit?: number;
    drains?: NpcStatDrain[];
    impactSound?: number;
    impactSoundRadius?: number;
    say?: string;
    minRange?: number;
    whenLowered?: NpcCurseHabit;
    atOnce?: boolean;
    asABlow?: boolean;
    targetAnimation?: number;
    freeze?: number;
    along?: NpcAttackConfig & { chance: number };
}

/**
 * How an NPC that casts from afar comes up to its target: after a cast it walks up by the one chance, and by the other it
 * walks up instead of casting. From then on it fights that target from beside.
 */
export interface NpcClosesIn {
    after: number;
    instead?: number;
}

export interface NpcCombatServerConfig {
    type?: CombatType;
    // The equipment bonus the NPC's melee rolls against on its target; crush when unset
    attack_type?: AttackType;
    // Whether the NPC attacks players in range on its own
    aggressive?: boolean;
    // How far, in tiles, an aggressive NPC looks for players
    aggression_radius?: number;
    // How far, in tiles, the NPC can attack from. One is melee reach
    attack_range?: number;
    // How far from its spawn the NPC will pursue a target; its wander radius plus two when unset
    max_range?: number;
    // Whether the NPC fights back when hit
    retaliates?: boolean;
    // How many ticks the death animation is given before the NPC is removed
    death_ticks?: number;
    // How many ticks after the last blow it begins to fall, for one that is not as the rest: one, or two if it was walking, when
    // unset. `death_ticks` count from the fall
    falls_after?: number;
    // A ranged NPC's graphics: the one over its head as it shoots, and the one that flies
    projectile?: NpcProjectileRef;
    // Where its projectiles leave from: its south-west tile (2004scape's npc_coord, the default), its centre (the
    // tile floor((size - 1) / 2) in from the south-west, as OSRS), or one tile from its middle toward the target on each
    // axis (the King Black Dragon's own script, and the metal dragons in recordings)
    projectile_origin?: ProjectileOrigin;
    // What their flight is counted from: its edge nearest the target (the default), or its south-west tile (Dagannoth
    // Supreme and Prime). Nothing to do with the tile they leave from
    projectile_distance?: ProjectileDistance;
    // The item key of what a ranged NPC shoots, for the odd one to fall at its target's feet
    ammunition?: string;
    // The key of the combat spell a magic NPC casts, from data/config/combat-spells.json
    spell?: string;
    // Hitpoints at or below which the NPC stops fighting and runs from its attacker
    retreat_hitpoints?: number;
    // The sounds of its attack, its block and its death, each a sound effect by number (the 435's) or key (a mod's)
    sounds?: { attack?: CacheRef; defend?: CacheRef; death?: CacheRef };
    // How many tiles off everybody hears it die, for one that whoever struck it down does not hear alone (a gargoyle that cracks apart)
    death_heard?: number;
    // The poison its blows carry: the severity a hit of more than nothing leaves on the target
    poison_severity?: number;
    // Refuses an attack, by hand or by spell, from a player who wields none of these (Delrith and Silverlight)
    attack_requires?: NpcWeaponRequirement;
    // A killing blow from a player who wields none of these restores it to full hitpoints instead (the Black
    // Knight Titan and Excalibur)
    death_requires?: NpcWeaponRequirement;
    // A demon, struck harder by a demonbane weapon such as Silverlight
    demon?: boolean;
    // Undead, and so open to Crumble Undead
    undead?: boolean;
    // A dragon's breath: the share of its turns at melee range it breathes on, whose rules weigh the player's
    // shield, prayer and potion (`chromatic` when unset, or `elvarg`), and how far it breathes from when it keeps
    // its distance (Elvarg's eight tiles; a dragon without `range` breathes only at melee range)
    dragonfire?: {
        chance: number;
        rules?: 'chromatic' | 'elvarg';
        range?: number;
        // The animation of its breath at melee range, on its own skeleton (the chromatic dragons' 84 when unset)
        animation?: number;
        // The breath from afar as this dragon breathes it: its animation, the graphic that flies and its flight, and
        // the one on the player; Elvarg's fire blast when unset (the metal dragons breathe their own)
        far_breath?: { animation?: number; launch?: number; travel?: number; impact?: number; profile?: ProjectileProfileConfig };
    };
    // The ways it attacks when there is more than one: each turn it picks, by weight, among those that reach
    attacks?: NpcAttackServerConfig[];
    // Item keys: an aggressive NPC leaves alone a player wearing any of them (a god's followers and his items)
    peaceful_to_wearers?: string[];
    // Never gets used to a player: stays aggressive however long they stay (bosses, dark beasts, as OSRS)
    ignores_tolerance?: boolean;
    // Hunts players however much stronger than it they are (2004scape's check_nottoostrong=off: the Mage Arena's
    // battle mages); an aggressive NPC otherwise leaves alone those over twice its level
    hunts_any_level?: boolean;
    // Fights whoever it is set upon though they are fighting something else outside a multi-way area (a nechryael's
    // death spawn, which LC 377's script runs with no in-combat checks)
    ignores_single_way?: boolean;
    // Its blows put nobody in combat: whoever it strikes does not fight back by themselves, may be fought by others and
    // may log out (a nechryael's death spawn)
    unnoticed?: boolean;
    // Only a blow that strikes true puts whoever it is aimed at in combat; until then they are fought by others too and do not fight back by
    // themselves (the shades of Mort'ton)
    misses_unnoticed?: boolean;
    // Protection prayers do nothing against its blows (death spawns, goraks)
    ignores_protection_prayers?: boolean;
    // Lets go of a target more than this many tiles from it, besides its leash
    loses_interest_beyond?: number;
    // Casts from afar and comes up to fight from beside (the druids)
    closes_in?: NpcClosesIn;
    // Ticks to each hitpoint it heals; every NPC's 100 when unset
    regeneration_ticks?: number;
    // The share of the usual combat experience it gives, 0 to 1: a quarter for the Abyss's creatures and for Chronozon, a
    // sixteenth for the random events' guardians.
    // UNVERIFIED (SV-6): the guardians' sixteenth is RuneHQ's alone (1 April 2006: "about 1/4 of a point xp per 1 HP damage you do,
    // instead of the usual 4 xp"). Lost City 377 has a quarter for them, and for Chronozon, which is why he has one here; the OSRS
    // wiki has a fortieth for some and all of it for the watchman. A film of 2005-07 with the experience in view would settle it.
    experience_share?: number;
}

export interface NpcCombatConfig {
    type: CombatType;
    attackType: AttackType;
    aggressive: boolean;
    aggressionRadius?: number;
    attackRange: number;
    maxRange?: number;
    retaliates: boolean;
    deathTicks?: number;
    fallsAfter?: number;
    projectile?: { launch?: number; travel?: number; profile?: ProjectileProfile };
    projectileOrigin: ProjectileOrigin;
    projectileDistance: ProjectileDistance;
    ammunition?: string;
    spell?: string;
    retreatHitpoints?: number;
    poisonSeverity?: number;
    sounds?: { attack?: number; defend?: number; death?: number };
    deathHeard?: number;
    attackRequires?: NpcWeaponRequirement;
    deathRequires?: NpcWeaponRequirement;
    demon: boolean;
    undead: boolean;
    dragonfire?: {
        chance: number;
        rules?: 'chromatic' | 'elvarg';
        range?: number;
        animation?: number;
        farBreath?: { animation?: number; launch?: number; travel?: number; impact?: number; profile?: ProjectileProfile };
    };
    // Every way it attacks, its one way included when the config names no list
    attacks: NpcAttackConfig[];
    peacefulToWearers?: string[];
    ignoresTolerance: boolean;
    huntsAnyLevel: boolean;
    ignoresSingleWay: boolean;
    unnoticed: boolean;
    missesUnnoticed: boolean;
    ignoresProtectionPrayers: boolean;
    losesInterestBeyond?: number;
    closesIn?: NpcClosesIn;
    regenerationTicks?: number;
    experienceShare: number;
}

/**
 * How an NPC takes part in what stands on tiles, named as 2004Scape's blockwalk: `npc` (the default) marks the
 * tiles it stands on and is stopped by marked tiles; `all` also stops players; `none` takes no part at all, neither
 * marking tiles nor being stopped by them, as most bosses (the God Wars generals and their minions among them).
 */
export type BlockWalk = 'none' | 'npc' | 'all';

export interface NpcServerConfig {
    extends?: string | string[];
    /** See {@link BlockWalk}. */
    block_walk?: BlockWalk;
    /** Where it walks: on land by default. See {@link MoveRestrict}. */
    move_restrict?: MoveRestrict;
    /** What the client is told of this NPC (docs/MODS.md#config): it owns an id, from the NPC registry. */
    cache?: NpcCacheBlock;
    /** Instead of a cache block: this NPC *is* the one with that key (same id, same look), with server facts of its own. */
    as?: string;
    skills?: NpcSkills;
    killable?: boolean;
    // Ticks between the NPC's removal on death and its return
    // How many ticks it is gone on an empty world; half of it on a full one (world/skill-util/respawn.ts)
    respawn_time?: number;
    combat?: NpcCombatServerConfig;
    offensive_stats?: {
        speed?: number;
        attack?: number;
        strength?: number;
        magic?: number;
        magic_strength?: number;
        ranged?: number;
        ranged_strength?: number;
    };
    defensive_stats?: DefensiveBonuses;
    variations?: [
        {
            suffix: string;
        } & NpcServerConfig,
    ];
    animations?: NpcCombatAnimationRefs;
    drop_table?: DropTable[];
    /**
     * Where the drop table comes from, in words (a 2004scape script, an OSRS wiki page), with any guess named: read
     * by people and the import tools, not by the game.
     */
    drop_source?: string;
    metadata: { [key: string]: unknown };
}

/**
 * Full server + cache details about a specific game NPC.
 */
export class NpcDetails extends NpcConfig {
    extends?: string | string[];
    blockWalk?: BlockWalk;
    moveRestrict?: MoveRestrict;
    key?: string;
    /** The NPC whose config this is a variation of (`rs:man` for `rs:man:0`): its hooks answer for this one too. */
    variationOf?: string;
    skills?: NpcSkills;
    killable?: boolean;
    respawnTime?: number;
    combat?: NpcCombatConfig;
    offensiveStats?: OffensiveStats;
    defensiveStats?: DefensiveBonuses;
    combatAnimations?: NpcCombatAnimations;
    dropTable?: DropTable[] = [];
    metadata?: { [key: string]: unknown } = {};

    public constructor(defaultValues: { [key: string]: any }) {
        super();
        Object.keys(defaultValues).forEach(key => (this[key] = defaultValues[key]));
    }
}

/**
 * The ways an NPC attacks: its list, each entry filled from the combat block where it says nothing, or its one way.
 */
/** A projectile's spot anims resolved (cache-refs). */
const resolveProjectile = (
    projectile: NpcProjectileRef | undefined,
    ref: RefResolver,
    where: string,
): { launch?: number; travel?: number; profile?: ProjectileProfile } | undefined =>
    projectile && {
        ...(projectile.launch !== undefined ? { launch: ref('spotanims', projectile.launch, `${where}'s launch graphic`) } : {}),
        ...(projectile.travel !== undefined ? { travel: ref('spotanims', projectile.travel, `${where}'s projectile`) } : {}),
        ...(projectile.profile !== undefined ? { profile: translateProjectileProfile(projectile.profile) } : {}),
    };

/**
 * What is wrong with how an NPC's projectiles are configured: where they leave from, and each profile named or given.
 */
export const npcProjectileProblems = (key: string, combat: NpcCombatServerConfig | undefined): string[] => {
    if (!combat) {
        return [];
    }
    const problems: string[] = [];
    if (combat.projectile_origin !== undefined && !PROJECTILE_ORIGINS.includes(combat.projectile_origin)) {
        problems.push(`${key}'s projectile_origin is "${combat.projectile_origin}"; known: ${PROJECTILE_ORIGINS.join(', ')}`);
    }
    if (combat.projectile_distance !== undefined && !PROJECTILE_DISTANCES.includes(combat.projectile_distance)) {
        problems.push(`${key}'s projectile_distance is "${combat.projectile_distance}"; known: ${PROJECTILE_DISTANCES.join(', ')}`);
    }
    const projectiles = [
        { projectile: combat.projectile, spell: combat.spell, impact: undefined, range: combat.attack_range },
        ...(combat.attacks ?? []).map(attack => ({
            projectile: attack.projectile,
            spell: attack.spell ?? combat.spell,
            impact: attack.impact,
            range: attack.attack_range,
        })),
    ];
    if (combat.dragonfire?.far_breath?.profile !== undefined) {
        problems.push(...projectileProfileProblems(combat.dragonfire.far_breath.profile, key));
    }
    for (const { projectile, spell, impact, range } of projectiles) {
        if (projectile?.profile !== undefined) {
            problems.push(...projectileProfileProblems(projectile.profile, key));
        }
        // Only a spell brings its own graphic to fly; a shot seen only where it lands (Jad's rock) names its impact, and
        // a ranged blow stated to be made from beside the target (a dust devil's) flies nowhere, its profile only its
        // timing
        if (projectile && projectile.travel === undefined && !spell && impact === undefined && range !== 1) {
            problems.push(`${key}'s projectile names no travel graphic, and casts no spell that has one`);
        }
    }
    return problems;
};

/** What is wrong with how far, and how late, an NPC's sounds are heard about it: the client's packet holds no more than so much. */
export const npcSoundProblems = (key: string, combat: NpcCombatServerConfig | undefined): string[] => {
    const attacks = (combat?.attacks ?? []).flatMap(attack => (attack.along ? [attack, attack.along] : [attack]));
    const reaches = [combat?.death_heard, ...attacks.flatMap(attack => [attack.sound_radius, attack.impact_sound_radius])];
    const late = attacks.filter(({ sound_radius, sound_delay = 0 }) => sound_radius !== undefined && sound_delay > LATEST_BEGUN);
    return [
        ...reaches
            .filter(tiles => tiles !== undefined && !(Number.isInteger(tiles) && tiles >= 1 && tiles <= FARTHEST_HEARD))
            .map(tiles => `${key} has a sound heard ${tiles} tiles off; a sound at a tile is heard 1 to ${FARTHEST_HEARD}`),
        ...late.map(({ sound_delay }) => `${key} has a sound ${sound_delay} cycles late; a sound at a tile waits ${LATEST_BEGUN} at most`),
    ];
};

const translateNpcAttacks = (combat: NpcCombatServerConfig, ref: RefResolver, where: string): NpcAttackConfig[] => {
    const base: NpcAttackServerConfig = {
        type: combat.type ?? 'melee',
        attack_type: combat.attack_type,
        attack_range: combat.attack_range,
        spell: combat.spell,
        projectile: combat.projectile,
        ammunition: combat.ammunition,
    };
    const translate = (attack: NpcAttackServerConfig): NpcAttackConfig => ({
        type: attack.type ?? base.type,
        attackType:
            attack.attack_type ?? (attack.type === 'magic' ? 'magic' : attack.type === 'ranged' ? 'ranged' : (base.attack_type ?? 'crush')),
        attackRange: attack.attack_range ?? (attack.type === base.type ? (base.attack_range ?? 1) : 1),
        spell: attack.spell ?? base.spell,
        projectile: resolveProjectile(attack.projectile ?? base.projectile, ref, where),
        impact: attack.impact === undefined ? undefined : ref('spotanims', attack.impact, `${where}'s impact graphic`),
        impactHeight: attack.impact_height,
        missImpact: attack.miss_impact === undefined ? undefined : ref('spotanims', attack.miss_impact, `${where}'s miss graphic`),
        ammunition: attack.ammunition ?? base.ammunition,
        animation: attack.animation === undefined ? undefined : ref('sequences', attack.animation, `${where}'s attack animation`),
        weight: attack.weight ?? 1,
        area: attack.area,
        maxHit: attack.max_hit,
        minHit: attack.min_hit,
        sound: attack.sound === undefined ? undefined : ref('sounds', attack.sound, `${where}'s attack sound`),
        soundRadius: attack.sound_radius,
        soundDelay: attack.sound_delay,
        missSound: attack.miss_sound === undefined ? undefined : ref('sounds', attack.miss_sound, `${where}'s miss sound`),
        drains: attack.drains,
        impactSoundRadius: attack.impact_sound_radius,
        impactSound: attack.impact_sound === undefined ? undefined : ref('sounds', attack.impact_sound, `${where}'s impact sound`),
        say: attack.say,
        minRange: attack.min_range,
        whenLowered: attack.when_lowered,
        atOnce: attack.at_once,
        asABlow: attack.as_a_blow,
        targetAnimation:
            attack.target_animation === undefined ? undefined : ref('sequences', attack.target_animation, `${where}'s target's animation`),
        freeze: attack.freeze,
        along: attack.along && { ...translate(attack.along), chance: attack.along.chance },
    });
    return (combat.attacks?.length ? combat.attacks : [base]).map(translate);
};

/** Combat animations with their references resolved. */
const resolveCombatAnimations = (
    key: string | undefined,
    animations: NpcCombatAnimationRefs | undefined,
    ref: RefResolver,
): NpcCombatAnimations => {
    const sequence = (animation: CacheRef, name: string) => ref('sequences', animation, `${key ?? 'An NPC'}'s ${name} animation`);
    const { attack, defend, death } = animations ?? {};
    return Object.fromEntries(
        Object.entries({
            attack: Array.isArray(attack)
                ? attack.map(each => sequence(each, 'attack'))
                : attack === undefined
                  ? undefined
                  : sequence(attack, 'attack'),
            defend: defend === undefined ? undefined : sequence(defend, 'defend'),
            death: death === undefined ? undefined : sequence(death, 'death'),
        }).filter(([, value]) => value !== undefined),
    );
};

/** Combat sounds with their references resolved. */
const resolveCombatSounds = (
    sounds: NpcCombatServerConfig['sounds'],
    ref: RefResolver,
    where: string,
): { attack?: number; defend?: number; death?: number } | undefined =>
    sounds &&
    Object.fromEntries(
        Object.entries(sounds)
            .filter(([, sound]) => sound !== undefined)
            .map(([name, sound]) => [name, ref('sounds', sound as CacheRef, `${where}'s ${name} sound`)]),
    );

/** The keys a config names among its models, animations and sounds, for the namespace check. */
const namedRefKeys = (config: NpcServerConfig): string[] => {
    const animations = config.animations ?? {};
    return refKeys([
        ...(config.cache?.models ?? []),
        ...(config.cache?.head_models ?? []),
        ...Object.values(config.cache?.animations ?? {}),
        config.cache?.transforms?.varbit ?? undefined,
        config.cache?.transforms?.varp ?? undefined,
        ...[animations.attack ?? []].flat(),
        animations.defend,
        animations.death,
        ...Object.values(config.combat?.sounds ?? {}),
        ...(config.combat?.attacks ?? []).flatMap(attack => [attack.sound, attack.miss_sound, attack.impact_sound]),
    ]);
};

export function translateNpcServerConfig(
    npcKey: string | undefined,
    config: NpcServerConfig,
    ref: RefResolver = nativeRefsOnly,
): NpcDetails {
    return new NpcDetails({
        key: npcKey,
        extends: config.extends || undefined,
        blockWalk: config.block_walk,
        moveRestrict: config.move_restrict,
        skills: config.skills || {},
        killable: config.killable || false,
        respawnTime: config.respawn_time,
        combat: config.combat
            ? {
                  type: config.combat.type ?? 'melee',
                  attackType: config.combat.attack_type ?? 'crush',
                  aggressive: config.combat.aggressive ?? false,
                  aggressionRadius: config.combat.aggression_radius,
                  attackRange: config.combat.attack_range ?? 1,
                  maxRange: config.combat.max_range,
                  retaliates: config.combat.retaliates ?? true,
                  deathTicks: config.combat.death_ticks,
                  fallsAfter: config.combat.falls_after,
                  projectile: resolveProjectile(config.combat.projectile, ref, npcKey ?? 'An NPC'),
                  projectileOrigin: config.combat.projectile_origin ?? 'south_west',
                  projectileDistance: config.combat.projectile_distance ?? 'edge',
                  ammunition: config.combat.ammunition,
                  spell: config.combat.spell,
                  retreatHitpoints: config.combat.retreat_hitpoints,
                  poisonSeverity: config.combat.poison_severity,
                  sounds: resolveCombatSounds(config.combat.sounds, ref, npcKey ?? 'An NPC'),
                  deathHeard: config.combat.death_heard,
                  attackRequires: config.combat.attack_requires,
                  deathRequires: config.combat.death_requires,
                  demon: config.combat.demon ?? false,
                  undead: config.combat.undead ?? false,
                  dragonfire: config.combat.dragonfire && {
                      chance: config.combat.dragonfire.chance,
                      rules: config.combat.dragonfire.rules,
                      range: config.combat.dragonfire.range,
                      animation: config.combat.dragonfire.animation,
                      farBreath: config.combat.dragonfire.far_breath && {
                          animation: config.combat.dragonfire.far_breath.animation,
                          launch: config.combat.dragonfire.far_breath.launch,
                          travel: config.combat.dragonfire.far_breath.travel,
                          impact: config.combat.dragonfire.far_breath.impact,
                          profile: config.combat.dragonfire.far_breath.profile
                              ? translateProjectileProfile(config.combat.dragonfire.far_breath.profile)
                              : undefined,
                      },
                  },
                  attacks: translateNpcAttacks(config.combat, ref, npcKey ?? 'An NPC'),
                  peacefulToWearers: config.combat.peaceful_to_wearers,
                  ignoresTolerance: config.combat.ignores_tolerance ?? false,
                  huntsAnyLevel: config.combat.hunts_any_level ?? false,
                  ignoresSingleWay: config.combat.ignores_single_way ?? false,
                  unnoticed: config.combat.unnoticed ?? false,
                  missesUnnoticed: config.combat.misses_unnoticed ?? false,
                  ignoresProtectionPrayers: config.combat.ignores_protection_prayers ?? false,
                  losesInterestBeyond: config.combat.loses_interest_beyond,
                  closesIn: config.combat.closes_in,
                  regenerationTicks: config.combat.regeneration_ticks,
                  experienceShare: config.combat.experience_share ?? 1,
              }
            : undefined,
        offensiveStats: config.offensive_stats
            ? {
                  speed: config.offensive_stats.speed || undefined,
                  attack: config.offensive_stats.attack || undefined,
                  strength: config.offensive_stats.strength || undefined,
                  magic: config.offensive_stats.magic || undefined,
                  magicStrength: config.offensive_stats.magic_strength || undefined,
                  ranged: config.offensive_stats.ranged || undefined,
                  rangedStrength: config.offensive_stats.ranged_strength || undefined,
              }
            : undefined,
        defensiveStats: config.defensive_stats || undefined,
        combatAnimations: resolveCombatAnimations(npcKey, config.animations, ref),
        dropTable: config.drop_table || undefined,
        metadata: config.metadata || {},
    });
}

/**
 * Lays `over` on `under` for raw NPC configs: objects merge key by key, while a list in `over` replaces the one
 * beneath it, so an NPC's own drop table is not padded out by its preset's.
 */
export const mergeRaw = <T>(under: T, over: unknown): T =>
    _.mergeWith({}, under, over, (_under: unknown, overValue: unknown) => (Array.isArray(overValue) ? overValue : undefined));

/**
 * An NPC config with its `extends` chain resolved: each preset (itself resolved first, so presets may extend
 * presets) is laid down in order and the NPC's own words go on top. Resolving the raw config, before translation
 * fills in its defaults, is what lets an NPC override one field of its preset.
 */
export const resolveNpcExtends = (
    config: NpcServerConfig,
    presets: NpcPresetConfiguration,
    seen: ReadonlySet<string> = new Set(),
): NpcServerConfig => {
    const { extends: extensions, ...own } = config;
    if (!extensions) {
        return config;
    }
    let resolved = {} as NpcServerConfig;
    for (const presetKey of typeof extensions === 'string' ? [extensions] : extensions) {
        const preset = presets[presetKey];
        if (!preset) {
            logger.warn(`NPC preset ${presetKey} not found`);
            continue;
        }
        if (seen.has(presetKey)) {
            logger.warn(`NPC preset ${presetKey} extends itself`);
            continue;
        }
        resolved = mergeRaw(resolved, resolveNpcExtends(preset as NpcServerConfig, presets, new Set([...seen, presetKey])));
    }
    return mergeRaw(resolved, own);
};

/**
 * Reads every NPC config under `path`, and then each mod's (`mods`, in load order), into the server's NPC details. An
 * NPC with a `cache` block owns an id, from the registry (which assigns one to a key it has not seen); one that is
 * `as` another is that NPC, with server facts of its own; one with neither is only a base for its variations.
 * `definitions` holds what the client is told of every NPC, by id, for the cache build and for reading.
 */
export async function loadNpcConfigurations(
    path: string,
    registry: NpcRegistry,
    mods: ModSource[] = [],
    ref: RefResolver = nativeRefsOnly,
): Promise<{
    npcs: { [key: string]: NpcDetails };
    npcIds: { [key: number]: string };
    npcPresets: NpcPresetConfiguration;
    definitions: Map<number, NpcDefinition>;
}> {
    const npcIds: { [key: number]: string } = {};
    const npcs: { [key: string]: NpcDetails } = {};
    const npcPresets: NpcPresetConfiguration = {};
    const problems: string[] = [];

    type Files = ({ presets?: NpcPresetConfiguration } & { [key: string]: NpcServerConfig })[];
    const sources: { files: Files; mod?: ModSource }[] = [{ files: await loadConfigurationFiles(path) }];
    for (const mod of mods) {
        sources.push({ files: await loadConfigurationFiles(mod.dir), mod });
    }

    // Presets first, from every file, since an NPC may extend a preset written in another file
    for (const { files, mod } of sources) {
        for (const npcConfigs of files) {
            for (const [presetKey, preset] of Object.entries(npcConfigs.presets ?? {})) {
                const problem = mod ? definedKeyProblem(mod, presetKey, 'its NPC presets') : null;
                problem ? problems.push(problem) : (npcPresets[presetKey] = preset);
            }
        }
    }

    // Every NPC and variation, resolved: its key, its config, and the mod that defines it.
    const entries: { key: string; config: NpcServerConfig; mod?: ModSource; variationOf?: string }[] = [];
    for (const { files, mod } of sources) {
        for (const npcConfigs of files) {
            for (const key of Object.keys(npcConfigs)) {
                if (key === 'presets') {
                    continue;
                }
                const definedProblem = mod ? definedKeyProblem(mod, key, 'its NPCs') : null;
                // A mod's own config adds server facts to an NPC its import defines: the key twice in one mod, exactly
                // one of the two with the cache block, is one NPC (docs/MODS.md#config)
                const existing = entries.find(entry => entry.key === key);
                const incoming = npcConfigs[key] as NpcServerConfig;
                if (!definedProblem && existing && mod && existing.mod === mod && !!existing.config.cache !== !!incoming.cache) {
                    if (incoming.variations?.length || existing.config.variations?.length) {
                        problems.push(`${key} is defined twice in ${mod.namespace}, and one of the two has variations`);
                        continue;
                    }
                    const added = resolveNpcExtends(incoming, npcPresets);
                    const [cached, server] = existing.config.cache ? [existing.config, added] : [added, existing.config];
                    existing.config = { ...(mergeRaw(cached, server) as NpcServerConfig), cache: cached.cache };
                    continue;
                }
                if (definedProblem || existing) {
                    problems.push(definedProblem ?? `${key} is defined twice`);
                    continue;
                }
                const npcConfig = resolveNpcExtends(npcConfigs[key] as NpcServerConfig, npcPresets);
                const { variations, ...baseConfig } = npcConfig;
                entries.push({ key, config: npcConfig, mod });
                // The variation is laid over the base before either is translated, so the defaults translation fills
                // in (melee, not aggressive, range one) come from the base's own words rather than overwriting them
                for (const variation of variations ?? []) {
                    const { cache: _baseCache, as: _baseAs, ...inherited } = baseConfig;
                    entries.push({
                        key: `${key}:${variation.suffix}`,
                        config: mergeRaw(inherited, resolveNpcExtends(variation, npcPresets)) as NpcServerConfig,
                        mod,
                        variationOf: key,
                    });
                }
            }
        }
    }

    // Ids first, for every NPC that owns one, so a transform may name an NPC defined later.
    for (const { key } of entries.filter(({ config }) => config.cache)) {
        registry.assign(key);
    }
    const owners = new Map(entries.filter(entry => entry.config.cache).map(entry => [entry.key, entry]));
    const definitions = new Map<number, NpcDefinition>();
    // Where each NPC's projectiles leave from and how they fly, native and mod NPCs alike
    for (const { key, config } of entries) {
        problems.push(...npcProjectileProblems(key, config.combat), ...npcSoundProblems(key, config.combat));
    }
    // A mod names only models and sequences it can see: its own, rs and its dependencies'.
    for (const { key, config, mod } of entries) {
        for (const named of mod ? namedRefKeys(config) : []) {
            const problem = namedKeyProblem(mod!, named, `${key}'s models, animations and transforms`);
            if (problem) {
                problems.push(problem);
            }
        }
    }
    for (const { key, config, mod } of entries) {
        if (config.cache) {
            const id = registry.idOf(key)!;
            try {
                for (const child of config.cache.transforms?.children ?? []) {
                    const named = child && mod ? namedKeyProblem(mod, child, `${key}'s transforms`) : null;
                    if (named) {
                        problems.push(named);
                    }
                }
                definitions.set(
                    id,
                    npcDefinitionFromBlock(id, config.cache, child => (owners.has(child) ? registry.idOf(child) : undefined), ref),
                );
            } catch (error) {
                problems.push((error as Error).message);
            }
        }
    }

    for (const { key, config, mod, variationOf } of entries) {
        let id: number | undefined;
        if (config.cache) {
            id = registry.idOf(key);
            npcIds[id!] = key;
        } else if (config.as) {
            const named = mod ? namedKeyProblem(mod, config.as, `${key}'s as`) : null;
            const owner = owners.get(config.as);
            if (named || !owner) {
                problems.push(named ?? `${key} is as ${config.as}, which is no NPC with a cache block`);
                continue;
            }
            id = registry.idOf(config.as);
        } else {
            continue;
        }
        const definition = definitions.get(id!);
        if (!definition) {
            continue;
        }
        try {
            npcs[key] = {
                ...translateNpcServerConfig(key, config, ref),
                ...npcConfigFromDefinition(definition),
                ...(variationOf ? { variationOf } : {}),
            } as NpcDetails;
        } catch (error) {
            problems.push((error as Error).message);
        }
    }

    if (problems.length) {
        throw new ModError(problems);
    }
    return { npcs, npcIds, npcPresets, definitions };
}
