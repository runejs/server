import { bossProblems, loadBosses } from './boss-registry';

jest.mock('@engine/config/config-handler', () => ({
    // The promises mod's overlay, as the boot lays it: the boss's own config names no mod's song
    bossOverlays: new Map([['boss:sir_mordred', { music: 'promises:mars_bringer_of_war' }]]),
    npcMap: { 'rs:sir_mordred': {}, 'rs:renegade_knight': {}, 'rs:sir_kay': {}, 'rs:white_knight': {}, 'rs:black_knight': {} },
    findItem: (key: string) => (key === 'rs:lit_black_candle' ? { gameId: 32 } : null),
    findSong: (key: string) =>
        ({
            'promises:mars_bringer_of_war': { archive: 'song' },
            'rs:lightwalk': { archive: 'song' },
            'rs:jingle_12': { archive: 'jingle' },
        })[key] ?? null,
}));

describe('boss definitions', () => {
    const minimal = { npc: 'rs:sir_mordred', phases: [{ from: 100 }] };

    it('loads the bosses in data/config/bosses', () => {
        const bosses = loadBosses();
        expect(bosses.get('boss:sir_mordred')?.phases.map(phase => phase.from)).toEqual([100, 66, 33]);
        expect(bosses.get('boss:false_knight')?.phases[1].as).toBe('rs:black_knight');
        expect(bosses.get('boss:sir_mordred')?.music).toBe('promises:mars_bringer_of_war');
        expect(bosses.get('boss:false_knight')?.music).toBeUndefined();
    });

    it('takes a boss with one phase from full hitpoints', () => {
        expect(bossProblems('boss:plain', minimal)).toEqual([]);
    });

    it('refuses an id that is not boss:<name>', () => {
        expect(bossProblems('mordred', minimal)).toEqual(['the id mordred is not boss:<lower_case_name>']);
    });

    it('refuses phases that do not start from 100 and fall', () => {
        expect(bossProblems('boss:a', { ...minimal, phases: [{ from: 90 }] }).join()).toContain('the first phase must be from 100');
        expect(bossProblems('boss:b', { ...minimal, phases: [{ from: 100 }, { from: 50 }, { from: 60 }] }).join()).toContain(
            'falling order',
        );
    });

    it('refuses an NPC or item the server does not know', () => {
        const unknown = {
            npc: 'rs:sir_nobody',
            phases: [{ from: 100, darkness: { level: 2, lessenedBy: ['rs:torch'] }, adds: [{ npc: 'rs:ghost_knight' }] }],
        };
        expect(bossProblems('boss:c', unknown)).toEqual([
            'no NPC config rs:sir_nobody',
            'no NPC config rs:ghost_knight',
            'no item config rs:torch',
        ]);
    });

    it('takes music and a victory jingle the server knows, and refuses others', () => {
        const scored = { ...minimal, music: 'rs:lightwalk', victoryJingle: 'rs:jingle_12', phases: [{ from: 100, music: 'rs:lightwalk' }] };
        expect(bossProblems('boss:d', scored)).toEqual([]);
        const unknown = { ...minimal, music: 'rs:nothing', victoryJingle: 'rs:lightwalk', phases: [{ from: 100, music: 'rs:jingle_12' }] };
        expect(bossProblems('boss:e', unknown)).toEqual(['no song rs:nothing', 'no song rs:jingle_12', 'no jingle rs:lightwalk']);
    });
});
