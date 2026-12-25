import { findMusicTrack } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** What the chatbox says to clicks in the music tab. Looping: a film of 18 September 2006 (Mo6AcO4rg4A, 1:10). */
describe("the music tab's lines", () => {
    const MUSIC_TAB = 13;
    const button = (child: number): string => `widget:${(239 << 16) | child}`;
    const LOOP = button(251);
    const LOCKED_SONG = 363;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const saidTo = async (target: string): Promise<string[]> => {
        await player.click(target);
        const { observations } = await time.advance(2);
        return observations.filter(seen => seen.type === 'message.ReceiveChatboxMessage').map(seen => String(seen.message));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1106 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        await player.openTab(MUSIC_TAB);
        await time.advance(1);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells of looping as LOOP is clicked on and off', async () => {
        expect(await saidTo(LOOP)).toEqual(['Music looping now enabled.']);
        expect(await saidTo(LOOP)).toEqual(['Music looping now disabled.']);
    });

    it('refuses a song that is still locked', async () => {
        const song = button(findMusicTrack(LOCKED_SONG)!.musicTabButtonId);
        await player.scroll(song);
        expect(await saidTo(song)).toEqual(['You have not unlocked this piece of music yet!']);
    });
});
