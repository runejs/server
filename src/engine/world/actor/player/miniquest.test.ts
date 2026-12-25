import { widgets } from '@engine/config/config-handler';
import { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import { colors } from '@engine/util/colors';
import { Player } from './player';
import { Quest, questPointsFor } from './quest';

jest.mock('@engine/plugins/loader', () => ({ ...jest.requireActual('@engine/plugins/loader'), questMap: {} }));

/**
 * A quest with no line in the quest tab (a miniquest, as 2006 had them): its progress and completion are kept like
 * any quest's, but nothing colours a tab line for it, no completion scroll or jingle plays, and it counts no points.
 */
const QUEST_LINE = 27;

const miniquest = new Quest({ id: 'test:miniquest', name: 'A Miniquest', points: 0, journalHandler: {}, onComplete: {} });
const quest = new Quest({
    id: 'test:quest',
    questTabId: QUEST_LINE,
    name: 'A Quest',
    points: 1,
    journalHandler: {},
    onComplete: { questCompleteWidget: { rewardText: ['A reward'] } },
});

const fakePlayer = () => {
    const fake = {
        quests: [] as PlayerQuest[],
        modifyWidget: jest.fn(),
        sendQuestVarps: jest.fn(),
        showWhenFree: jest.fn((show: () => void) => show()),
        showQuestComplete: jest.fn(),
        getQuestPoints: () => 0,
        outgoingPackets: { updateClientConfig: jest.fn() },
    };
    return fake;
};

type Fake = ReturnType<typeof fakePlayer>;
const setQuestProgress = (player: Fake, questId: string, progress: number | 'complete'): void =>
    Player.prototype.setQuestProgress.call(player, questId, progress);
const updateQuestTab = (player: Fake): void => (Player.prototype as unknown as { updateQuestTab: () => void }).updateQuestTab.call(player);
const tabWrites = (player: Fake) => player.modifyWidget.mock.calls.filter(([widgetId]) => widgetId === widgets.questTab);

beforeAll(() => {
    Object.assign(questMap, { [miniquest.id]: miniquest, [quest.id]: quest });
});

describe('a quest without a quest-tab line', () => {
    it('is under way and complete like any quest', () => {
        const player = fakePlayer();
        setQuestProgress(player, miniquest.id, 1);
        expect(player.quests[0].progress).toBe(1);
        setQuestProgress(player, miniquest.id, 'complete');
        expect(player.quests[0].complete).toBe(true);
    });

    it('colours no line when it starts or completes', () => {
        const player = fakePlayer();
        setQuestProgress(player, miniquest.id, 1);
        setQuestProgress(player, miniquest.id, 'complete');
        expect(tabWrites(player)).toEqual([]);
    });

    it('completes without the scroll or its jingle', () => {
        const player = fakePlayer();
        setQuestProgress(player, miniquest.id, 'complete');
        expect(player.showQuestComplete).not.toHaveBeenCalled();
    });

    it('is left out when the quest tab is sent, its varps still sent', () => {
        const player = fakePlayer();
        const started = new PlayerQuest(miniquest.id);
        started.progress = 1;
        player.quests.push(started);
        updateQuestTab(player);
        expect(tabWrites(player)).toEqual([[widgets.questTab, { childId: QUEST_LINE, textColor: colors.red }]]);
        expect(player.sendQuestVarps).toHaveBeenCalledWith(miniquest);
    });

    it('counts no quest points', () => {
        const done = new PlayerQuest(miniquest.id);
        done.complete = true;
        expect(questPointsFor([done], questMap)).toBe(0);
    });
});

describe('a quest with a quest-tab line', () => {
    it('turns its line yellow on starting and green on completion, with the scroll', () => {
        const player = fakePlayer();
        setQuestProgress(player, quest.id, 1);
        setQuestProgress(player, quest.id, 'complete');
        expect(tabWrites(player)).toEqual([
            [widgets.questTab, { childId: QUEST_LINE, textColor: colors.yellow }],
            [widgets.questTab, { childId: QUEST_LINE, textColor: colors.green }],
        ]);
        expect(player.showQuestComplete).toHaveBeenCalledWith(quest);
    });
});
