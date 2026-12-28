import { widgets } from '@engine/config/config-handler';
import { Player } from './player';
import { Quest } from './quest';

/** Where the thing on a quest's scroll stands: a few quests have it lower than the window does, and the client keeps it where the last scroll left it. */
describe('the thing on a quest scroll', () => {
    const THING = 3;
    const questWith = (modelDown?: number) =>
        new Quest({
            id: 'test:quest',
            questTabId: 27,
            name: 'A Quest',
            points: 1,
            journalHandler: {},
            onComplete: { questCompleteWidget: { itemId: 995, modelZoom: 260, modelDown, jingle: 'test' } },
        });
    const movedOn = (...quests: Quest[]): unknown[][] => {
        const moveWidgetChild = jest.fn();
        const player = {
            modifyWidget: jest.fn(),
            outgoingPackets: { setItemOnWidget: jest.fn(), moveWidgetChild },
            interfaceState: { openWidget: jest.fn() },
            music: { jingle: jest.fn() },
            sendMessage: jest.fn(),
        };
        quests.forEach(quest => (Player.prototype as any).showQuestComplete.call(player, quest));
        return moveWidgetChild.mock.calls;
    };

    it('is moved down as its quest asks, and back for the next that asks nothing', () => {
        expect(movedOn(questWith(40), questWith())).toEqual([
            [widgets.questReward, THING, 0, 40],
            [widgets.questReward, THING, 0, 0],
        ]);
    });
});
