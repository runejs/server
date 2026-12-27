import type { Player } from '@engine/world/actor/player/player';
import { MusicPlayerMode } from '@engine/world/sound/music';
import { unlocks } from '@plugins/music/hears';
import { songOfTheStorm } from './song';
import { Stage } from './stages';

jest.mock('@plugins/music/hears', () => ({ unlocks: jest.fn() }));

const INCANTATION = 519;
const GRIP_OF_THE_TALON = 520;

/** A player somewhere in the quest, and what is asked of their music. */
const playerAt = (progress: number, musicPlayerMode = MusicPlayerMode.AUTO, complete = false) => {
    const held = { change: jest.fn(), release: jest.fn() };
    const quest = { progress, complete };
    const music = { hold: jest.fn(() => held) };
    return { player: { getQuest: () => quest, settings: { musicPlayerMode }, music } as unknown as Player, quest, music, held };
};
const unlocked = () => jest.mocked(unlocks).mock.calls.map(([, song]) => song);

describe("the storm's two songs", () => {
    beforeEach(() => jest.mocked(unlocks).mockClear());

    it.each([
        ['before Denath calls', Stage.bookRead, false, []],
        ['once he has', Stage.firstRitual, false, [INCANTATION]],
        ['once the demon has come', Stage.demonHere, false, [INCANTATION, GRIP_OF_THE_TALON]],
        ['for whoever was through before they came into the tab', Stage.demonDead, true, [INCANTATION, GRIP_OF_THE_TALON]],
    ])('are in the music tab %s', (_, stage, complete, songs) => {
        songOfTheStorm(playerAt(stage, MusicPlayerMode.AUTO, complete).player);
        expect(unlocked()).toEqual(songs);
    });

    it('play one after the other, and give the music back as he falls', () => {
        const { player, quest, music, held } = playerAt(Stage.firstRitual);
        songOfTheStorm(player);
        expect(music.hold.mock.calls).toEqual([['rs:song_519']]);
        quest.progress = Stage.demonHere;
        songOfTheStorm(player);
        expect(held.change.mock.calls).toEqual([['rs:song_520']]);
        quest.progress = Stage.demonDead;
        songOfTheStorm(player);
        expect(held.release).toHaveBeenCalledTimes(1);
    });

    it('leave whoever has chosen a song by hand with theirs, and are in the tab all the same', () => {
        const { player, music } = playerAt(Stage.demonHere, MusicPlayerMode.MANUAL);
        songOfTheStorm(player);
        expect(music.hold).not.toHaveBeenCalled();
        expect(unlocked()).toEqual([INCANTATION, GRIP_OF_THE_TALON]);
    });
});
