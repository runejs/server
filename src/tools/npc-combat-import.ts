import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, relative } from 'path';

/**
 * `npm run npcs:combat-2004scape -- --2004scape <Server/data/src> --sounds <2327-sound.txt> [--write] [--hand]`: gives the
 * imported NPCs that offer Attack but have no combat block 2004scape's combat for the same NPC: its levels, bonuses,
 * speed, style and reach, its aggression, its animations, sounds and death drop, and how soon it comes back.
 *
 * - Entries under data/config/npcs/imported/ are written (the tool-made ones); hand-written configs, and their
 *   variations, only with `--hand`, otherwise reported. Only where the 435 id is 2004scape's too, the names agree, and 2004scape gives the NPC
 *   hitpoints (the game's own "same name, different thing" guard: ids decide, names only confirm).
 * - Sequences and spot anims keep their ids between 2004scape and the 435 cache. Sounds do not: 2004scape's synth
 *   names are matched to OSRS's sound ids (cache 2327's names; OSRS kept the 2006 ids), and an unknown name is
 *   left out. Items are matched by 2004scape's object id to the item registry's key.
 * - An NPC whose attack is magic (2004scape's magic style, its spell cast by a script) is reported and left out: its
 *   spell is not in its config.
 *
 * Without `--write` it only reports. The files are written with four-space JSON; run `npx biome format --write` on
 * the changed files after, as for every config file.
 */

type Props = Record<string, string>;
export interface Definition {
    debugName: string;
    props: Props;
    params: Props;
}

export interface CombatImportReport {
    written: string[];
    handWritten: string[];
    magic: string[];
    scriptedCasters: string[];
    nameMismatch: string[];
    noStats: string[];
    unmappedSounds: string[];
    unmappedItems: string[];
}

export const walk = (dir: string, suffix: string): string[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path, suffix) : path.endsWith(suffix) ? [path] : [];
    });

/** A `.pack` file's `id=name` lines, by name. */
export const readPack = (path: string): Map<string, number> =>
    new Map(
        readFileSync(path, 'utf8')
            .split('\n')
            .filter(line => line.includes('='))
            .map(line => {
                const [id, name] = line.split('=');
                return [name.trim(), Number(id)];
            }),
    );

/** Every 2004scape `.npc` definition, by its id. */
export const read2004scapeNpcs = (source: string): Map<number, Definition> => readDefinitions(source, 'npc');

/** Every definition of a config type in a 2004scape-layout source (`.npc`, `.obj`...), by its id in the type's pack. */
export const readDefinitions = (source: string, type: 'npc' | 'obj'): Map<number, Definition> => {
    const ids = readPack(join(source, 'pack', `${type}.pack`));
    const definitions = new Map<number, Definition>();
    for (const file of walk(join(source, 'scripts'), `.${type}`)) {
        let current: Definition | null = null;
        for (const raw of readFileSync(file, 'utf8').split('\n')) {
            const line = raw.trim();
            const header = line.match(/^\[(.+)\]$/);
            if (header) {
                current = { debugName: header[1], props: {}, params: {} };
                const id = ids.get(header[1]);
                if (id !== undefined) {
                    definitions.set(id, current);
                }
                continue;
            }
            const param = line.match(/^param=([a-z_0-9]+),(.*)$/);
            if (current && param) {
                current.params[param[1]] = param[2].trim();
                continue;
            }
            const prop = line.match(/^([a-z_0-9]+)=(.*)$/);
            if (current && prop) {
                current.props[prop[1]] = prop[2].trim();
            }
        }
    }
    return definitions;
};

/**
 * The NPCs, and the categories (`_name`), whose attack script casts a spell: 2004scape's casters fight from their
 * `ai_applayer2` / `ai_opplayer2` scripts, not from a style param.
 */
export const read2004scapeCasters = (source: string): Set<string> => {
    const casters = new Set<string>();
    for (const file of walk(join(source, 'scripts'), '.rs2')) {
        let target: string | null = null;
        for (const line of readFileSync(file, 'utf8').split('\n')) {
            const header = line.match(/^\[([a-z_0-9]+),([^\]]+)\]/);
            if (header) {
                target = /^ai_(ap|op)player2$/.test(header[1]) ? header[2] : null;
            }
            if (target && line.includes('cast_spell')) {
                casters.add(target);
            }
        }
    }
    return casters;
};

/**
 * NPCs the game renamed between 2004 and late 2006, the same id the same NPC: the 435 name, and 2004scape's. Their
 * models were remade too, so only a person's judgement says they are the same; the spawn import uses this list.
 */
export const RENAMED: Record<string, readonly string[]> = {
    'hill giant': ['giant'],
    'grizzly bear': ['bear'],
    'black bear': ['bear'],
    'baby dragon': ['baby blue dragon', 'baby red dragon'],
    // Quest characters named in full by 2006 (Lost City 377 has the short names at the same ids)
    'captain lawgof': ['dwarf commander'],
    'black knight captain': ['black knight'],
    'doug deeping': ['digsite workman'],
    'aluft gianne snr.': ['aluft gianne'],
    'gypsy aris': ['gypsy'],
    'surgeon general tafani': ['tafani'],
};

/** Whether `earlier` is a name RENAMED knows the NPC named `ours` (the 435's, lower case) went by. */
export const wasNamed = (ours: string, earlier: string | null | undefined): boolean =>
    !!earlier && (RENAMED[ours.trim().toLowerCase()] ?? []).includes(earlier.trim().toLowerCase());

/**
 * The casters whose scripts are only a spell or a choice of spells, as read from them: the spell, its weight, and a
 * max hit the script forces (2004scape's npc_cast_spell_with_forced_max_hit). Casters whose scripts do more (the
 * skeleton mage's three-stat rot, Melzar's cabbage and zap, Nezikchened's quest fight; Kolodion's forms are
 * configured by hand) are not here and stay reported.
 */
/**
 * One of a scripted caster's ways of attacking: a spell of the player's book; its ordinary swing (`melee`, the
 * script's npc_default_attack); or a spell of its own, by 2004scape's names for its animation, graphics and sound, its
 * flight profile (start and end heights, delay, slope, length, offset, step, as its spotanim_proj) and the stats it
 * lowers.
 */
type CasterAttack =
    | { spell: string; weight?: number; maxHit?: number }
    | { melee: true; weight: number }
    | {
          own: {
              anim: string;
              launch?: string;
              travel: string;
              profile: [number, number, number, number, number, number, number];
              impact: string;
              impactHeight: number;
              // Its success sound, and its fail sound, by their OSRS names (the sound ids are OSRS's)
              /** As it is cast, whether or not it hits. */
              castSound?: string;
              /** As it lands, when it hits. */
              sound?: string;
              missSound?: string;
              maxHit?: number;
              // Tiles: not cast from nearer (Nezikchened casts only at a player more than one away)
              minRange?: number;
              range?: number;
              drains?: { skill: 'attack' | 'strength' | 'defence'; constant: number; percent: number }[];
              say?: string;
          };
          weight: number;
      };

const CASTER_ATTACKS: Record<string, CasterAttack[]> = {
    // wizard.rs2: Fire Strike, forced to 4
    wizard: [{ spell: 'rs:fire_strike', maxHit: 4 }],
    // witch.rs2: Weaken while the target is not weakened, else Earth Strike; here half and half (a weakened target
    // loses the witch a Weaken turn where 2004scape casts Earth Strike)
    witch1: [{ spell: 'rs:weaken' }, { spell: 'rs:earth_strike' }],
    // fire_warrior_of_leskarus.rs2: Fire Blast, forced to 8
    ikov_firewarrior: [{ spell: 'rs:fire_blast', maxHit: 8 }],
    // zamorak_wizard.rs2 (the hard clue's): Flames of Zamorak
    trail_hard: [{ spell: 'rs:flames_of_zamorak' }],
    // skeleton_mage.rs2: one turn in four (2004scape's estimate from 100 attacks), while none of the three is lowered,
    // its rot (magic_spell_skeleton_mage); its swing otherwise
    skeletonmage: [
        { melee: true, weight: 3 },
        {
            own: {
                anim: 'human_castweaken',
                launch: 'weaken_casting',
                travel: 'earthblast_travel',
                profile: [43, 31, 51, 16, -5, 64, 10],
                impact: 'curse_impact',
                impactHeight: 124,
                sound: 'undead_rot',
                drains: [
                    { skill: 'attack', constant: 0, percent: 5 },
                    { skill: 'strength', constant: 0, percent: 5 },
                    { skill: 'defence', constant: 0, percent: 5 },
                ],
                say: 'I infect your body with rot...',
            },
            weight: 1,
        },
    ],
    // melzar_the_mad.rs2, his turns beside the player (ai_opplayer2), out of 128: Weaken 20 while strength is not
    // lowered, Curse 20 while defence is not, Fire Strike 20, his cabbage 20 (melzar.plugin.ts, which also says his
    // lines), and the kick otherwise. Where a curse cannot take, its share goes among the rest by weight, where the
    // script passes Weaken's to Curse. His turns from afar (ai_applayer2: a quarter of them casts, the Zap among
    // them; the rest close in) are not written: he closes in to fight
    // nezikchened.rs2: his slash beside the player (ai_opplayer2), and from more than a tile away his own spell
    // (magic_spell_nezikchened, every 5 ticks): demon_casting, his flamestrike's flight and impact (at 0, where 2004scape
    // notes OSRS may have 124), up to 18. Its sounds, earth_strike_all and earth_strike_fail in 2004scape's synths, are
    // OSRS's Earth Strike cast and the spell fail by name (an inference: 2004scape's synth ids are not ours). Legends'
    // Quest's part of him is not written: there is no Legends' Quest here
    nezikchened: [
        { melee: true, weight: 1 },
        {
            own: {
                anim: 'demon_casting',
                travel: 'nezik_flamestrike_travel',
                profile: [43, 31, 51, 16, -5, 64, 10],
                impact: 'nezik_flamestrike',
                impactHeight: 0,
                // 2004scape has it as the success sound, played at the cast: by its name it is the cast's
                castSound: 'earthstrike_cast_and_fire',
                missSound: 'spellfail',
                maxHit: 18,
                minRange: 2,
                range: 10,
            },
            weight: 1,
        },
    ],
    melzar_the_mad: [
        { melee: true, weight: 48 },
        { spell: 'rs:weaken', weight: 20 },
        { spell: 'rs:curse', weight: 20 },
        { spell: 'rs:fire_strike', weight: 20 },
    ],
};

const STYLES = ['stab', 'slash', 'crush', 'ranged', 'magic'] as const;
const STYLE_CONSTANTS: Record<string, number> = {
    '^stab_style': 0,
    '^slash_style': 1,
    '^crush_style': 2,
    '^ranged_style': 3,
    '^magic_style': 4,
};

// 2004scape's defaults (npc_combat.param, combat.param, NpcType)
const DEFAULTS = {
    damagetype: 2,
    attackrate: 4,
    attackAnim: 'human_unarmedpunch',
    defendAnim: 'human_unarmed_def',
    deathAnim: 'human_death',
    attackSound: 'unarmed_punch',
    defendSound: 'human_hit4',
    deathSound: 'human_death',
    deathDrop: 'bones',
    maxrange: 7,
    respawnrate: 100,
};

export interface CombatImportSources {
    source: string;
    soundNames: string;
    npcsDir: string;
    npcRegistry: string;
    itemRegistry: string;
    // The combat spells, for a caster's spell animations (data/config/combat-spells.json)
    spells: string;
}

/**
 * Builds the combat blocks and, with `write`, puts them into the imported files, and with `hand` into the
 * hand-written ones too (their entries and variations alike).
 */
export const importNpcCombat = (paths: CombatImportSources, options: { write: boolean; hand: boolean }): CombatImportReport => {
    const definitions = read2004scapeNpcs(paths.source);
    const seqs = readPack(join(paths.source, 'pack', 'seq.pack'));
    const objs = readPack(join(paths.source, 'pack', 'obj.pack'));
    const spotanims = readPack(join(paths.source, 'pack', 'spotanim.pack'));
    const sounds = new Map(
        readFileSync(paths.soundNames, 'utf8')
            .split('\n')
            .filter(line => line.includes('\t'))
            .map(line => {
                const [id, name] = line.split('\t');
                return [name.trim(), Number(id)];
            }),
    );
    const npcIds: Record<string, number> = JSON.parse(readFileSync(paths.npcRegistry, 'utf8')).ids;
    const itemKeys = new Map(
        Object.entries(JSON.parse(readFileSync(paths.itemRegistry, 'utf8')).ids as Record<string, number>).map(([key, id]) => [id, key]),
    );
    const casters = read2004scapeCasters(paths.source);
    const spellTable = JSON.parse(readFileSync(paths.spells, 'utf8')) as {
        animation: number;
        spells: { key: string; animation?: number }[];
    };
    const spellAnimations = new Map(spellTable.spells.map(spell => [spell.key, spell.animation ?? spellTable.animation]));
    const report: CombatImportReport = {
        written: [],
        handWritten: [],
        magic: [],
        scriptedCasters: [],
        nameMismatch: [],
        noStats: [],
        unmappedSounds: [],
        unmappedItems: [],
    };

    const sound = (name: string, key: string): number | undefined => {
        // A sound of null is none, not one to find
        if (name === 'null') {
            return undefined;
        }
        const id = sounds.get(name);
        if (id === undefined && !report.unmappedSounds.includes(`${name} (${key})`)) {
            report.unmappedSounds.push(`${name} (${key})`);
        }
        return id;
    };

    /**
     * The combat to add to one entry or variation, or null (with why in the report) where there is none to add.
     */
    const combatFor = (key: string, entry: Record<string, unknown>, file: string, hand: boolean): Record<string, unknown> | null => {
        const cache = entry.cache as { name?: string; options?: (string | null)[] } | undefined;
        if (entry.combat || entry.extends || !cache?.options?.includes('Attack')) {
            return null;
        }
        const id = npcIds[key];
        const definition = id === undefined ? undefined : definitions.get(id);
        if (!definition) {
            return null;
        }
        const ours = (cache.name ?? '').toLowerCase();
        const theirs = (definition.props.name ?? '').toLowerCase();
        if (theirs !== ours && !wasNamed(ours, theirs)) {
            report.nameMismatch.push(`${key} (${cache.name} / 2004scape ${definition.props.name})`);
            return null;
        }
        if (!definition.props.hitpoints) {
            report.noStats.push(key);
            return null;
        }
        const { props, params } = definition;
        const style = STYLES[STYLE_CONSTANTS[params.damagetype] ?? DEFAULTS.damagetype];
        if (style === 'magic') {
            report.magic.push(key);
            return null;
        }
        const casts = CASTER_ATTACKS[definition.debugName];
        if (!casts && (casters.has(definition.debugName) || (props.category && casters.has(`_${props.category}`)))) {
            report.scriptedCasters.push(`${key} (${definition.debugName})`);
            return null;
        }
        if (!relative(paths.npcsDir, file).startsWith('imported') && !hand) {
            report.handWritten.push(`${key} (${relative(paths.npcsDir, file)})`);
            return null;
        }
        const level = (name: string): number | undefined => (props[name] !== undefined ? Number(props[name]) : undefined);
        const skills = Object.fromEntries(
            ['hitpoints', 'attack', 'strength', 'defence', 'magic', 'ranged']
                .map(skill => [skill, level(skill)] as const)
                .filter(([, value]) => value !== undefined),
        );
        const bonus = (name: string): number | undefined => (params[name] !== undefined ? Number(params[name]) : undefined);
        const prune = <T extends Record<string, unknown>>(object: T): T =>
            Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined)) as T;

        const huntmode = props.huntmode;
        // A caster that also swings fights as a melee NPC whose attacks include its spells
        const swings = casts?.some(cast => 'melee' in cast) ?? false;
        const spot = (name: string): number | undefined => {
            const id = spotanims.get(name);
            if (id === undefined) report.unmappedSounds.push(`spotanim ${name} (${key})`);
            return id;
        };
        const combat = prune({
            type: casts && !swings ? 'magic' : style === 'ranged' ? 'ranged' : 'melee',
            attack_type: casts && !swings ? 'magic' : style,
            // A caster's spells, each cast with the spell's own animation (the book's when it has none)
            attacks: casts?.map(cast => {
                if ('melee' in cast) {
                    return prune({
                        type: 'melee',
                        attack_type: style,
                        // A swing reaches a tile, whatever the caster's attackrange its spells are cast from
                        attack_range: 1,
                        weight: cast.weight,
                        animation: seqs.get(params.attack_anim ?? DEFAULTS.attackAnim),
                    });
                }
                if ('own' in cast) {
                    const { own } = cast;
                    const [start_height, end_height, delay, slope, length, offset, step] = own.profile;
                    return prune({
                        type: 'magic',
                        attack_type: 'magic',
                        weight: cast.weight,
                        animation: seqs.get(own.anim),
                        attack_range: own.range,
                        min_range: own.minRange,
                        projectile: prune({
                            launch: own.launch === undefined ? undefined : spot(own.launch),
                            travel: spot(own.travel),
                            profile: { start_height, end_height, delay, slope, length, offset, step },
                        }),
                        impact: spot(own.impact),
                        impact_height: own.impactHeight,
                        sound: own.castSound === undefined ? undefined : sound(own.castSound, key),
                        impact_sound: own.sound === undefined ? undefined : sound(own.sound, key),
                        miss_sound: own.missSound === undefined ? undefined : sound(own.missSound, key),
                        max_hit: own.maxHit,
                        drains: own.drains,
                        say: own.say,
                    });
                }
                return prune({
                    type: 'magic',
                    spell: cast.spell,
                    weight: cast.weight ?? 1,
                    max_hit: cast.maxHit,
                    animation: spellAnimations.get(cast.spell),
                });
            }),
            attack_range: props.attackrange !== undefined ? Math.max(1, Number(props.attackrange)) : undefined,
            max_range: props.maxrange !== undefined ? Number(props.maxrange) : DEFAULTS.maxrange,
            aggressive: huntmode ? true : undefined,
            aggression_radius: huntmode && props.huntrange ? Number(props.huntrange) : undefined,
            hunts_any_level: huntmode?.startsWith('aggressive') ? true : undefined,
            retreat_hitpoints: bonus('retreat'),
            undead: params.undead && params.undead !== '0' ? true : undefined,
            demon: params.demonbane_vulnerable === 'yes' ? true : undefined,
            projectile:
                style === 'ranged' && (params.proj_launch || params.proj_travel)
                    ? prune({ launch: spotanims.get(params.proj_launch ?? ''), travel: spotanims.get(params.proj_travel ?? '') })
                    : undefined,
            sounds: prune({
                attack: sound(params.attack_sound ?? DEFAULTS.attackSound, key),
                defend: sound(params.defend_sound ?? DEFAULTS.defendSound, key),
                death: sound(params.death_sound ?? DEFAULTS.deathSound, key),
            }),
        });

        const drop = params.death_drop ?? DEFAULTS.deathDrop;
        let dropTable: { itemKey: string; frequency: string; amount: number }[] | undefined;
        if (drop !== 'null') {
            const itemKey = itemKeys.get(objs.get(drop) ?? -1);
            if (itemKey) {
                dropTable = [{ itemKey, frequency: 'always', amount: 1 }];
            } else {
                report.unmappedItems.push(`${drop} (${key})`);
            }
        }

        const additions = prune({
            killable: true,
            respawn_time: props.respawnrate !== undefined ? Number(props.respawnrate) : DEFAULTS.respawnrate,
            skills,
            offensive_stats: prune({
                speed: bonus('attackrate') ?? DEFAULTS.attackrate,
                attack: bonus('attackbonus'),
                strength: bonus('strengthbonus'),
                ranged: bonus('rangebonus'),
            }),
            defensive_stats: prune({
                stab: bonus('stabdefence'),
                slash: bonus('slashdefence'),
                crush: bonus('crushdefence'),
                magic: bonus('magicdefence'),
                ranged: bonus('rangedefence'),
            }),
            animations: prune({
                // A caster's attack animation is each spell's own (and its swing's, written on the swing)
                attack: casts ? undefined : seqs.get(params.attack_anim ?? DEFAULTS.attackAnim),
                defend: seqs.get(params.defend_anim ?? DEFAULTS.defendAnim),
                death: seqs.get(params.death_anim ?? DEFAULTS.deathAnim),
            }),
            combat,
            drop_table: dropTable,
        });
        report.written.push(key);
        return additions;
    };

    for (const file of walk(paths.npcsDir, '.json')) {
        const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>;
        let changed = false;
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets') {
                continue;
            }
            const additions = combatFor(key, entry, file, options.hand);
            if (additions) {
                entries[key] = { ...entry, ...additions };
                changed = true;
                continue;
            }
            // A variation is its own NPC (`<key>:<suffix>`), with its own cache block, unless the entry fights already
            const variations = entry.variations as (Record<string, unknown> & { suffix: string | number })[] | undefined;
            if (!variations || entry.combat || entry.extends) {
                continue;
            }
            entry.variations = variations.map(variation => {
                const found = combatFor(`${key}:${variation.suffix}`, variation, file, options.hand);
                if (!found) {
                    return variation;
                }
                changed = true;
                return { ...variation, ...found };
            });
        }
        if (changed && options.write) {
            writeFileSync(file, `${JSON.stringify(entries, null, 4)}\n`);
        }
    }
    return report;
};

if (require.main === module) {
    const arg = (name: string): string | undefined => {
        const index = process.argv.indexOf(`--${name}`);
        return index === -1 ? undefined : process.argv[index + 1];
    };
    const source = arg('2004scape');
    const soundNames = arg('sounds');
    if (!source || !soundNames) {
        process.stderr.write(
            'Usage: npcs:combat-2004scape -- --2004scape <Server/data/src> --sounds <2327-sound.txt> [--write] [--hand]\n',
        );
        process.exit(1);
    }
    const report = importNpcCombat(
        {
            source,
            soundNames,
            npcsDir: 'data/config/npcs',
            npcRegistry: 'data/config/npc-registry.json',
            itemRegistry: 'data/config/item-registry.json',
            spells: 'data/config/combat-spells.json',
        },
        { write: process.argv.includes('--write'), hand: process.argv.includes('--hand') },
    );
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
