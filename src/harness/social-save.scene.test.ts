import { readFileSync } from 'fs';
import { join } from 'path';
import type { PlayerSave } from '@engine/world/actor/player/player-data';
import { saveDirectory } from '@engine/world/actor/player/player-data';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** A save from before the social module, with friends, an ignored player and private chat on friends. */
describe('friends out of an old save', () => {
    const OLD = JSON.parse(readFileSync('src/harness/fixtures/saves/before-quest-varps.json', 'utf8')) as PlayerSave;
    const FRIENDS_ONLY = 1;
    const FRIENDS_TAB = 8;
    const SAVED = {
        friendsList: ['harness2', 'someone_away'],
        ignoreList: ['a_scammer'],
        settings: { ...OLD.settings, privateChatMode: FRIENDS_ONLY },
    };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 181 });
        scene.placePlayer({ save: { ...OLD, ...SAVED } });
        scene.placeSecondPlayer({ at: { x: 3223, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const friendsTab = async (): Promise<(string | null | undefined)[]> => {
        await player.openTab(FRIENDS_TAB);
        await time.advance(1);
        return ((await player.interfaces()).widgets.tabArea ?? []).filter(({ visible, text }) => visible && text).map(({ text }) => text);
    };

    it('are on the client, and go back into the save as they were', async () => {
        for (let login = 0; login < 2; login++) {
            expect(await friendsTab()).toEqual(expect.arrayContaining(['Harness2', 'World1', 'Someone Away', 'Offline']));
            const self = scene.world.findPlayer(scene.username)!;
            expect(self.social.ignored).toEqual(['a_scammer']);
            self.save();
            const { friendsList, ignoreList, settings } = JSON.parse(
                readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8'),
            ) as PlayerSave;
            // A login fills in the settings a save this old lacks
            expect({ friendsList, ignoreList, settings }).toEqual({ ...SAVED, settings: expect.objectContaining(SAVED.settings) });
            await scene.relog(time);
        }
    }, 120_000);
});
