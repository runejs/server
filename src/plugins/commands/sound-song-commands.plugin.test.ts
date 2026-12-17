const songs = [
    { key: 'rs:al_kharid', id: 50, name: 'Al Kharid', archive: 'song' },
    { key: 'rs:lightwalk', id: 74, name: 'Lightwalk', archive: 'song' },
    { key: 'promises:mars_bringer_of_war', id: 700, name: 'Bringer of War', archive: 'song' },
    { key: 'promises:oppi_fjellet_black', id: 701, name: 'Oppi fjellet (Black)', archive: 'song' },
    { key: 'promises:oppi_fjellet_dark', id: 702, name: 'Oppi fjellet (Dark)', archive: 'song' },
    { key: 'promises:lightwalk_remix', id: 703, name: 'Lightwalk Remix', archive: 'song' },
    { key: 'one:theme', id: 704, name: 'Theme One', archive: 'song' },
    { key: 'two:theme', id: 705, name: 'Theme Two', archive: 'song' },
    ...Array.from({ length: 10 }, (_, i) => ({ key: `rs:attack${i + 1}`, id: 24 + i, name: `Attack${i + 1}`, archive: 'song' })),
];

jest.mock('@engine/config/config-handler', () => ({
    findSong: (key: string) =>
        songs.find(song => song.key === key) ??
        (key === 'rs:jingle_12' ? { key: 'rs:jingle_12', id: 12, name: 'jingle 12', archive: 'jingle' } : null),
    allSongs: () => songs,
}));

import plugin from './sound-song-commands.plugin';

describe('::song', () => {
    const hook = (plugin.hooks as any[]).find(candidate => candidate.commands === 'song');
    const run = (song: string | number) => {
        const played: number[] = [];
        const jingles: string[] = [];
        const messages: string[] = [];
        const player = {
            outgoingPackets: { playSong: (id: number) => played.push(id) },
            music: { jingle: (key: string) => jingles.push(key) },
            sendMessage: (text: string) => messages.push(text),
        };
        hook.handler({ player, args: { song } });
        return { played, jingles, messages };
    };

    test('plays a number as given', () => {
        expect(run(74).played).toEqual([74]);
        expect(run('74').played).toEqual([74]);
    });

    test("plays the game's own song by name, any spacing or case", () => {
        expect(run('al_kharid').played).toEqual([50]);
        expect(run('Al Kharid').played).toEqual([50]);
    });

    test('plays a song by its namespaced key, and a jingle as a jingle', () => {
        expect(run('promises:mars_bringer_of_war').played).toEqual([700]);
        expect(run('rs:jingle_12')).toMatchObject({ played: [], jingles: ['rs:jingle_12'] });
        expect(run('jingle_12')).toMatchObject({ played: [], jingles: ['rs:jingle_12'] });
    });

    test("finds a mod's song by a bare name: its key's local part, or the start of it", () => {
        expect(run('mars_bringer_of_war').played).toEqual([700]);
        expect(run('mars').played).toEqual([700]);
        expect(run('Oppi Fjellet Dark').played).toEqual([702]);
    });

    test("prefers the game's own song of that name over a mod's", () => {
        expect(run('lightwalk').played).toEqual([74]);
    });

    test('lists the songs a name could mean instead of guessing', () => {
        expect(run('oppi')).toEqual({
            played: [],
            jingles: [],
            messages: [
                'oppi could be: Oppi fjellet (Black) (promises:oppi_fjellet_black), Oppi fjellet (Dark) (promises:oppi_fjellet_dark).',
            ],
        });
        // The same local part in two namespaces
        expect(run('theme').messages).toEqual(['theme could be: Theme One (one:theme), Theme Two (two:theme).']);
        // A game song's and a mod song's starts
        expect(run('light').messages).toEqual(['light could be: Lightwalk (rs:lightwalk), Lightwalk Remix (promises:lightwalk_remix).']);
    });

    test('lists at most eight, and says how many more', () => {
        const { played, messages } = run('attack');
        expect(played).toEqual([]);
        expect(messages[0]).toMatch(/^attack could be: Attack1 \(rs:attack1\), .*Attack8 \(rs:attack8\), and 2 more\.$/);
    });

    test('says so for a song it does not know', () => {
        expect(run('nothing_here')).toMatchObject({ played: [], messages: ['No song matches nothing_here.'] });
        expect(run('nobody:nothing')).toMatchObject({ played: [], messages: ['No song nobody:nothing.'] });
    });
});
