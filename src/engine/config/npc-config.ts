import type { QuestRequirement } from '@engine/action/hook/action-hook';
import type { AttackType, CombatType } from '@engine/action/pipe/combat-modifier.action';
import type { DefensiveBonuses } from '@engine/config/item-config';
import { logger } from '@runejs/common';
import { loadConfigurationFiles } from '@runejs/common/fs';
import { NpcConfig } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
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

export interface DropTable {
    itemKey: string;
    frequency: string;
    amount?: number;
    amountMax?: number;
    questRequirement?: QuestRequirement;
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
    // A ranged NPC's graphics: the one over its head as it shoots, and the one that flies
    projectile?: { launch?: number; travel: number };
    // The item key of what a ranged NPC shoots, for the odd one to fall at its target's feet
    ammunition?: string;
    // The key of the combat spell a magic NPC casts, from data/config/combat-spells.json
    spell?: string;
    // Hitpoints at or below which the NPC stops fighting and runs from its attacker
    retreat_hitpoints?: number;
    // The sounds of its attack, its block and its death, as synth ids
    sounds?: { attack?: number; defend?: number; death?: number };
    // The poison its blows carry: the severity a hit of more than nothing leaves on the target
    poison_severity?: number;
    // Refuses an attack, by hand or by spell, from a player who wields none of these (Delrith and Silverlight)
    attack_requires?: NpcWeaponRequirement;
    // A killing blow from a player who wields none of these restores it to full hitpoints instead (the Black
    // Knight Titan and Excalibur)
    death_requires?: NpcWeaponRequirement;
    // A demon, struck harder by a demonbane weapon such as Silverlight
    demon?: boolean;
    // A dragon's breath: the share of its turns at melee range it breathes on, whose rules weigh the player's
    // shield, prayer and potion (`chromatic` when unset, or `elvarg`), and how far it breathes from when it keeps
    // its distance (Elvarg's eight tiles; a dragon without `range` breathes only at melee range)
    dragonfire?: { chance: number; rules?: 'chromatic' | 'elvarg'; range?: number };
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
    projectile?: { launch?: number; travel: number };
    ammunition?: string;
    spell?: string;
    retreatHitpoints?: number;
    poisonSeverity?: number;
    sounds?: { attack?: number; defend?: number; death?: number };
    attackRequires?: NpcWeaponRequirement;
    deathRequires?: NpcWeaponRequirement;
    demon: boolean;
    dragonfire?: { chance: number; rules?: 'chromatic' | 'elvarg'; range?: number };
}

export interface NpcServerConfig {
    extends?: string | string[];
    game_id: number;
    skills?: NpcSkills;
    killable?: boolean;
    // Ticks between the NPC's removal on death and its return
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
    animations?: NpcCombatAnimations;
    drop_table?: DropTable[];
    metadata: { [key: string]: unknown };
}

/**
 * Full server + cache details about a specific game NPC.
 */
export class NpcDetails extends NpcConfig {
    extends?: string | string[];
    key?: string;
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

export function translateNpcServerConfig(npcKey: string | undefined, config: NpcServerConfig): NpcDetails {
    return new NpcDetails({
        key: npcKey,
        extends: config.extends || undefined,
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
                  projectile: config.combat.projectile,
                  ammunition: config.combat.ammunition,
                  spell: config.combat.spell,
                  retreatHitpoints: config.combat.retreat_hitpoints,
                  poisonSeverity: config.combat.poison_severity,
                  sounds: config.combat.sounds,
                  attackRequires: config.combat.attack_requires,
                  deathRequires: config.combat.death_requires,
                  demon: config.combat.demon ?? false,
                  dragonfire: config.combat.dragonfire,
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
        combatAnimations: config.animations || {},
        dropTable: config.drop_table || undefined,
        metadata: config.metadata || {},
    });
}

/**
 * Lays `over` on `under` for raw NPC configs: objects merge key by key, while a list in `over` replaces the one
 * beneath it, so an NPC's own drop table is not padded out by its preset's.
 */
const mergeRaw = <T>(under: T, over: unknown): T =>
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

export async function loadNpcConfigurations(path: string): Promise<{
    npcs: { [key: string]: NpcDetails };
    npcIds: { [key: number]: string };
    npcPresets: NpcPresetConfiguration;
}> {
    const npcIds: { [key: number]: string } = {};
    const npcs: { [key: string]: NpcDetails } = {};
    let npcPresets: NpcPresetConfiguration = {};

    const files = await loadConfigurationFiles<{ presets: NpcPresetConfiguration | undefined } & { [key: string]: NpcServerConfig }>(path);

    // Presets first, from every file, since an NPC may extend a preset written in another file
    for (const npcConfigs of files) {
        if (npcConfigs.presets) {
            npcPresets = { ...npcPresets, ...npcConfigs.presets };
        }
    }

    files.forEach(npcConfigs => {
        for (const key of Object.keys(npcConfigs)) {
            if (key === 'presets') {
                continue;
            }
            const npcConfig = resolveNpcExtends(npcConfigs[key] as NpcServerConfig, npcPresets);
            if (!isNaN(npcConfig.game_id)) {
                npcIds[npcConfig.game_id] = key;
                npcs[key] = {
                    ...translateNpcServerConfig(key, npcConfig),
                    ...filestore.configStore.npcStore.getNpc(npcConfig.game_id),
                };
            }
            if (npcConfig.variations) {
                for (const variation of npcConfig.variations) {
                    try {
                        const subKey = key + ':' + variation.suffix;
                        // The variation is laid over the base before either is translated, so the defaults
                        // translation fills in (melee, not aggressive, range one) come from the base's own
                        // words rather than overwriting them
                        const { variations: _variations, ...baseConfig } = npcConfig;
                        const variationConfig = mergeRaw(baseConfig, resolveNpcExtends(variation, npcPresets)) as NpcServerConfig;
                        npcIds[variation.game_id] = subKey;
                        npcs[subKey] = {
                            ...translateNpcServerConfig(subKey, variationConfig),
                            ...filestore.configStore.npcStore.getNpc(variationConfig.game_id),
                        } as NpcDetails;
                    } catch (error) {
                        logger.error(`Error registering npc variant ${key}_${variation.suffix}`);
                        logger.error(error);
                    }
                }
            }
        }
    });

    return { npcs, npcIds, npcPresets };
}
