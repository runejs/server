jest.mock('@engine/config/config-handler', () => ({
    findSong: (key: string) =>
        ({
            'rs:al_kharid': { key: 'rs:al_kharid', id: 50, name: 'Al Kharid', archive: 'song' },
            'promises:mars_bringer_of_war': { key: 'promises:mars_bringer_of_war', id: 700, name: 'Bringer of War', archive: 'song' },
            'rs:jingle_12': { key: 'rs:jingle_12', id: 12, name: 'jingle 12', archive: 'jingle' },
        })[key] ?? null,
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

    test('plays an added song by its namespaced key, and a jingle as a jingle', () => {
        expect(run('promises:mars_bringer_of_war').played).toEqual([700]);
        expect(run('rs:jingle_12')).toMatchObject({ played: [], jingles: ['rs:jingle_12'] });
    });

    test('says so for a song it does not know', () => {
        expect(run('nothing_here')).toMatchObject({ played: [], messages: ['No song rs:nothing_here.'] });
    });
});
