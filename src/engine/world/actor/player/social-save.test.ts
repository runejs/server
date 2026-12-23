import { PrivateChatMode } from '@engine/social/social';
import { type PlayerSave, defaultSettings, loadSettings, loadSocial } from './player-data';

/** The friends, ignores and private chat of a save, whose format is as it was before `social` had them. */
describe("a save's friends", () => {
    /** As every save before December 2026 has it: the mode among the settings. */
    const settings = { ...defaultSettings(), privateChatMode: PrivateChatMode.FRIENDS, tradeMode: 2 };

    it('come out of an old save, and leave its other settings as they were', () => {
        const save = { friendsList: ['bob', 'carl'], ignoreList: ['dora'], settings } as PlayerSave;
        expect(loadSocial(save)).toEqual({ friends: ['bob', 'carl'], ignored: ['dora'], chatMode: PrivateChatMode.FRIENDS });
        const { privateChatMode: _, ...others } = settings;
        expect(loadSettings(save)).toEqual(others);
    });

    it('may be missing from an older one', () => {
        expect(loadSocial({} as PlayerSave)).toEqual({ friends: undefined, ignored: undefined, chatMode: undefined });
        expect(loadSettings({} as PlayerSave)).toEqual({ ...defaultSettings() });
    });
});
