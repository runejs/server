import { questMap } from '@engine/plugins/loader';
import { Quest } from '@engine/world/actor/player/quest';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A quest that borrows another quest's line in the quest tab: its text shows from login, and it survives the tab
 * being taken away and put back (as a canoe ride does), which makes the client reload the line from the cache.
 */
describe('a borrowed quest-tab line', () => {
    const QUEST_TAB = 274;
    const QUEST_TAB_SIDEBAR = 2;
    const HOLY_GRAIL_LINE = 77;
    const QUEST_ID = 'test:borrowed_line';
    const TITLE = 'The Unholy Grail';
    // Yellow, the colour of a quest in progress, as it survives the packet's 16-bit colour (the cache's line is red)
    const YELLOW = 'f8f800';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const line = async () => {
        await player.openTab(QUEST_TAB_SIDEBAR);
        await time.advance(2);
        const widgets = Object.values((await player.interfaces()).widgets).flat();
        const found = widgets.find(widget => widget?.id === ((QUEST_TAB << 16) | HOLY_GRAIL_LINE));
        return { text: found?.text, color: found?.color };
    };

    let atLogin: { text?: string; color?: string };
    let afterSwap: { text?: string; color?: string };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3 });
        questMap[QUEST_ID] = new Quest({
            id: QUEST_ID,
            questTabId: HOLY_GRAIL_LINE,
            name: TITLE,
            points: 1,
            journalHandler: {},
            onComplete: { questCompleteWidget: { rewardText: [] } },
            questTabText: TITLE,
        });
        scene.placePlayer({ quests: { [QUEST_ID]: 10 } });
        ({ player, time } = await scene.begin());

        atLogin = await line();

        const server = scene.world.findPlayer(scene.username)!;
        server.setSidebarWidget(QUEST_TAB_SIDEBAR, null);
        await time.advance(2);
        server.setSidebarWidget(QUEST_TAB_SIDEBAR, QUEST_TAB);
        await time.advance(2);
        afterSwap = await line();
    });

    afterAll(async () => {
        delete questMap[QUEST_ID];
        await scene.destroy();
    });

    it('shows the quest title from login', () => {
        expect(atLogin).toEqual({ text: TITLE, color: YELLOW });
    });

    it('keeps the title and colour after the tab is taken away and put back', () => {
        expect(afterSwap).toEqual({ text: TITLE, color: YELLOW });
    });
});
