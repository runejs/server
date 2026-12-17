import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { bossOverlays, findItem, findSong, npcMap } from '@engine/config/config-handler';
import { logger } from '@runejs/common';
import { type BossDefinition, BossSchema } from './boss-schema';

export const BOSS_DIRECTORY = join('data', 'config', 'bosses');

/**
 * Reads every boss in `data/config/bosses`: each file an object of bosses keyed `boss:<name>`. A boss whose shape
 * is wrong, or that names an NPC or item the server does not know, is left out with the reasons logged. The mods'
 * overlays (their music and victory jingle, checked at boot) are laid over the bosses they name.
 */
export const loadBosses = (directory: string = BOSS_DIRECTORY): Map<string, BossDefinition> => {
    const bosses = new Map<string, BossDefinition>();
    let files: string[] = [];
    try {
        files = readdirSync(directory).filter(file => file.endsWith('.json'));
    } catch {
        return bosses;
    }
    for (const file of files) {
        const entries = JSON.parse(readFileSync(join(directory, file), 'utf8')) as Record<string, unknown>;
        for (const [id, raw] of Object.entries(entries)) {
            const problems = bossProblems(id, raw);
            if (problems.length) {
                logger.error(`[bosses] ${id} in ${file} was not loaded:\n  ${problems.join('\n  ')}`);
                continue;
            }
            bosses.set(id, { ...BossSchema.parse(raw), ...bossOverlays.get(id) });
        }
    }
    for (const id of bossOverlays.keys()) {
        if (!bosses.has(id)) {
            logger.error(`[bosses] a mod's overlay names ${id}, which is no boss: it is left out`);
        }
    }
    return bosses;
};

/**
 * What is wrong with a boss definition: its id, its shape, and the NPCs and items it names.
 */
export const bossProblems = (id: string, raw: unknown): string[] => {
    const problems: string[] = [];
    if (!/^boss:[a-z0-9_]+$/.test(id)) {
        problems.push(`the id ${id} is not boss:<lower_case_name>`);
    }
    const parsed = BossSchema.safeParse(raw);
    if (!parsed.success) {
        return [...problems, ...parsed.error.issues.map(issue => `${issue.path.join('.') || '(boss)'}: ${issue.message}`)];
    }
    const boss = parsed.data;
    const npcs = [
        boss.npc,
        ...(boss.keeper ? [boss.keeper] : []),
        ...boss.phases.flatMap(phase => [...(phase.as ? [phase.as] : []), ...phase.adds.map(add => add.npc)]),
    ];
    for (const npc of npcs) {
        if (!npcMap[npc]) {
            problems.push(`no NPC config ${npc}`);
        }
    }
    for (const item of boss.phases.flatMap(phase => phase.darkness?.lessenedBy ?? [])) {
        if (!findItem(item)) {
            problems.push(`no item config ${item}`);
        }
    }
    const songs = [...(boss.music ? [boss.music] : []), ...boss.phases.flatMap(phase => (phase.music ? [phase.music] : []))];
    for (const key of songs) {
        if (findSong(key)?.archive !== 'song') {
            problems.push(`no song ${key}`);
        }
    }
    if (boss.victoryJingle && findSong(boss.victoryJingle)?.archive !== 'jingle') {
        problems.push(`no jingle ${boss.victoryJingle}`);
    }
    return problems;
};

let loaded: Map<string, BossDefinition> | null = null;

export const findBoss = (id: string): BossDefinition | undefined => {
    loaded ??= loadBosses();
    return loaded.get(id);
};

/** Forgets the loaded bosses, so the next lookup reads the files again: a boss written while the server runs. */
export const reloadBosses = (): void => {
    loaded = null;
};
