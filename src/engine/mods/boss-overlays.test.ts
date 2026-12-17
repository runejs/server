import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Song } from '@engine/config/song-registry';
import { loadBossOverlays } from './boss-overlays';
import type { ModSource } from './content';

describe("mods' overlays on the game's bosses", () => {
    let dir: string;
    const songs: Record<string, Song> = {
        'promises:mars_bringer_of_war': { key: 'promises:mars_bringer_of_war', id: 700, name: 'Bringer of War', archive: 'song' },
        'rs:jingle_12': { key: 'rs:jingle_12', id: 12, name: 'Jingle 12', archive: 'jingle' },
        'other:theme': { key: 'other:theme', id: 701, name: 'Theme', archive: 'song' },
    };
    const findSong = (key: string) => songs[key] ?? null;
    const source = (namespace: string, overlays: object, visible = ['rs', namespace]): ModSource => {
        const sourceDir = join(dir, namespace);
        mkdirSync(sourceDir, { recursive: true });
        writeFileSync(join(sourceDir, 'bosses.json'), JSON.stringify(overlays));
        return { namespace, dir: sourceDir, visible: new Set(visible) };
    };

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'boss-overlays-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("bind a mod's song and a jingle to a boss", () => {
        const { overlays, problems } = loadBossOverlays(
            [source('promises', { 'boss:sir_mordred': { music: 'promises:mars_bringer_of_war', victoryJingle: 'rs:jingle_12' } })],
            findSong,
        );
        expect(problems).toEqual([]);
        expect(overlays.get('boss:sir_mordred')).toEqual({ music: 'promises:mars_bringer_of_war', victoryJingle: 'rs:jingle_12' });
    });

    it('refuse a song the mod cannot see, one that is not there, a jingle as music, and two mods on one field', () => {
        const { problems } = loadBossOverlays(
            [
                source('promises', { 'boss:sir_mordred': { music: 'promises:mars_bringer_of_war' } }),
                source('rival', {
                    'boss:sir_mordred': { music: 'other:theme' },
                    'boss:false_knight': { music: 'rival:nothing', victoryJingle: 'promises:mars_bringer_of_war' },
                    mordred: { music: 'rs:jingle_12' },
                }),
                source('third', { 'boss:sir_mordred': { music: 'promises:mars_bringer_of_war' } }, ['rs', 'third', 'promises']),
            ],
            findSong,
        );
        expect(problems).toEqual([
            'rival names other:theme in its overlay on boss:sir_mordred, but does not depend on other (add it to depends_on)',
            "rival's overlay on boss:false_knight names rival:nothing, which is no song",
            'rival names promises:mars_bringer_of_war in its overlay on boss:false_knight, but does not depend on promises (add it to depends_on)',
            "rival's overlay on mordred: mordred is not boss:<lower_case_name>",
            "third and promises both set boss:sir_mordred's music: they collide",
        ]);
    });
});
