import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { SongKeySchema, type Song } from '@engine/config/song-registry';
import { type ModSource, namedKeyProblem } from '@engine/mods/content';
import { z } from 'zod';

/**
 * A mod's binding of its music to a boss the game already has (MODS-PLAN.md, songs at M4): an overlay on the boss's
 * key in the mod's `config/bosses/*.json`, `{ "boss:sir_mordred": { "music": "promises:mars_bringer_of_war" } }`.
 * Native content never names a mod's song (it would not load with the mod off), so the mod owns both the song and its
 * use; with the mod off, the boss fights to the area's music.
 */
const OverlaySchema = z
    .object({
        // The song through the fight, in place of the area's
        music: SongKeySchema.optional(),
        // The jingle as the boss falls
        victoryJingle: SongKeySchema.optional(),
    })
    .strict();

export type BossOverlay = z.infer<typeof OverlaySchema>;

const BOSS_KEY = /^boss:[a-z0-9_]+$/;

/**
 * Every mod's boss overlays, laid together by boss. A mod names only songs it can see that exist in the right archive;
 * two mods setting the same field of the same boss collide. Reasons come back with the overlays, every one at once.
 */
export const loadBossOverlays = (
    sources: ModSource[],
    findSong: (key: string) => Song | null,
): { overlays: Map<string, BossOverlay>; problems: string[] } => {
    const overlays = new Map<string, BossOverlay>();
    const setBy = new Map<string, string>();
    const problems: string[] = [];
    for (const source of sources) {
        const files = readdirSync(source.dir)
            .filter(file => file.endsWith('.json'))
            .sort();
        for (const file of files) {
            const entries = JSON.parse(readFileSync(join(source.dir, file), 'utf8')) as Record<string, unknown>;
            for (const [boss, raw] of Object.entries(entries)) {
                const where = `${source.namespace}'s overlay on ${boss}`;
                if (!BOSS_KEY.test(boss)) {
                    problems.push(`${where}: ${boss} is not boss:<lower_case_name>`);
                    continue;
                }
                const parsed = OverlaySchema.safeParse(raw);
                if (!parsed.success) {
                    problems.push(
                        ...parsed.error.issues.map(issue => `${where}: ${issue.path.join('.') || '(overlay)'}: ${issue.message}`),
                    );
                    continue;
                }
                const fields: [keyof BossOverlay, string | undefined, 'song' | 'jingle'][] = [
                    ['music', parsed.data.music, 'song'],
                    ['victoryJingle', parsed.data.victoryJingle, 'jingle'],
                ];
                for (const [field, key, archive] of fields) {
                    if (key === undefined) {
                        continue;
                    }
                    const fieldProblem =
                        namedKeyProblem(source, key, `its overlay on ${boss}`) ??
                        (findSong(key)?.archive === archive ? null : `${where} names ${key}, which is no ${archive}`) ??
                        (setBy.has(`${boss} ${field}`)
                            ? `${source.namespace} and ${setBy.get(`${boss} ${field}`)} both set ${boss}'s ${field}: they collide`
                            : null);
                    if (fieldProblem) {
                        problems.push(fieldProblem);
                        continue;
                    }
                    setBy.set(`${boss} ${field}`, source.namespace);
                    overlays.set(boss, { ...overlays.get(boss), [field]: key });
                }
            }
        }
    }
    return { overlays, problems };
};
