import { readFileSync, writeFileSync } from 'fs';
import { relative } from 'path';
import { type NpcPresetConfiguration, type NpcServerConfig, mergeRaw, resolveNpcExtends } from '@engine/config/npc-config';
import { walk } from './npc-combat-import';

/**
 * `npm run npcs:combat-twins -- [--write] [--hand]`: gives an NPC that offers Attack but has no combat the fight of
 * its twin: an NPC that does fight and has the same name, combat level, size, and stand and walk sequences. The 435 cache
 * holds many NPCs twice or more under later ids (the same giant, guard or goblin placed in another area), and those
 * copies were left without combat by the imports, which match by 2004scape's ids or the wiki's names.
 *
 * - The twin's config is resolved as the loader resolves it (its presets, and for a variation its parent's words
 *   beneath its own), and its fighting fields are copied: so the copy fights exactly as the twin does.
 * - Twins that disagree among themselves leave the NPC as it is, reported.
 * - Only the tool-made imported files unless `--hand`.
 *
 * Written as four-space JSON; run `npx biome format --write` on the changed files after.
 */

const FIGHT_FIELDS = [
    'killable',
    'respawn_time',
    'skills',
    'offensive_stats',
    'defensive_stats',
    'animations',
    'combat',
    'drop_table',
] as const;

type Raw = Record<string, unknown> & {
    cache?: {
        name?: string;
        combat_level?: number;
        size?: number;
        models?: number[];
        options?: (string | null)[];
        animations?: { stand?: number; walk?: number };
    };
};

export interface TwinsReport {
    written: string[];
    handWritten: string[];
    disagreeing: string[];
    // Copies whose models are not their twin's: the same NPC re-dressed, given its fight
    variantModels: string[];
}

interface Place {
    file: string;
    key: string;
    // The variation's index under its parent, for a variation
    variation?: number;
    raw: Raw;
    resolved: Raw;
}

/**
 * What makes two NPCs one to fight: the name and combat level (a same-named NPC of the same level fights alike), and
 * the size and the stand and walk sequences (the same skeleton, so the twin's fighting animations fit). Models may
 * differ: a re-dressed copy is the same NPC, and is listed as a variant.
 */
const signature = (raw: Raw): string | null =>
    raw.cache?.name
        ? JSON.stringify([
              raw.cache.name,
              raw.cache.combat_level,
              raw.cache.size ?? 1,
              raw.cache.animations?.stand,
              raw.cache.animations?.walk,
          ])
        : null;
const modelsOf = (raw: Raw): string => JSON.stringify(raw.cache?.models ?? []);

const fightOf = (resolved: Raw): Record<string, unknown> =>
    Object.fromEntries(FIGHT_FIELDS.filter(field => resolved[field] !== undefined).map(field => [field, resolved[field]]));

export const copyTwinCombat = (npcsDir: string, options: { write: boolean; hand: boolean }): TwinsReport => {
    const files = new Map(walk(npcsDir, '.json').map(file => [file, JSON.parse(readFileSync(file, 'utf8')) as Record<string, Raw>]));
    const presets: NpcPresetConfiguration = {};
    for (const entries of files.values()) {
        Object.assign(presets, (entries.presets as unknown as NpcPresetConfiguration | undefined) ?? {});
    }

    // Every NPC and variation, with its config resolved as the loader resolves it
    const places: Place[] = [];
    for (const [file, entries] of files) {
        for (const [key, entry] of Object.entries(entries)) {
            if (key === 'presets') {
                continue;
            }
            const resolved = resolveNpcExtends(entry as unknown as NpcServerConfig, presets) as unknown as Raw;
            const { variations, ...base } = resolved as Raw & { variations?: Raw[] };
            places.push({ file, key, raw: entry, resolved: base });
            const { cache: _cache, as: _as, ...inherited } = base;
            ((entry as { variations?: Raw[] }).variations ?? []).forEach((variation, index) => {
                const merged = mergeRaw(inherited, resolveNpcExtends(variation as unknown as NpcServerConfig, presets)) as unknown as Raw;
                places.push({
                    file,
                    key: `${key}:${(variation as { suffix?: string | number }).suffix}`,
                    variation: index,
                    raw: variation,
                    resolved: merged,
                });
            });
        }
    }

    const fighters = new Map<string, Place[]>();
    for (const place of places) {
        const sig = signature(place.resolved);
        if (sig && place.resolved.combat) {
            fighters.set(sig, [...(fighters.get(sig) ?? []), place]);
        }
    }

    const report: TwinsReport = { written: [], handWritten: [], disagreeing: [], variantModels: [] };
    const changed = new Set<string>();
    for (const place of places) {
        const { resolved, raw } = place;
        if (resolved.combat || !resolved.cache?.options?.includes('Attack')) {
            continue;
        }
        const twins = fighters.get(signature(resolved) ?? '') ?? [];
        if (twins.length === 0) {
            continue;
        }
        const fights = new Set(twins.map(twin => JSON.stringify(fightOf(twin.resolved))));
        if (fights.size !== 1) {
            report.disagreeing.push(`${place.key} (${twins.map(twin => twin.key).join(', ')})`);
            continue;
        }
        if (!relative(npcsDir, place.file).startsWith('imported') && !options.hand) {
            report.handWritten.push(`${place.key} (${relative(npcsDir, place.file)})`);
            continue;
        }
        Object.assign(raw, fightOf(twins[0].resolved));
        report.written.push(`${place.key} <- ${twins[0].key}`);
        if (modelsOf(resolved) !== modelsOf(twins[0].resolved)) {
            report.variantModels.push(`${place.key} (${resolved.cache?.name} ${resolved.cache?.combat_level}) <- ${twins[0].key}`);
        }
        changed.add(place.file);
    }

    if (options.write) {
        for (const file of changed) {
            writeFileSync(file, `${JSON.stringify(files.get(file), null, 4)}\n`);
        }
    }
    return report;
};

if (require.main === module) {
    const report = copyTwinCombat('data/config/npcs', { write: process.argv.includes('--write'), hand: process.argv.includes('--hand') });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
