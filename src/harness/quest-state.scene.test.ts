import { readFileSync } from 'fs';
import { join } from 'path';
import { widgets } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { PlayerSave } from '@engine/world/actor/player/player-data';
import { saveDirectory } from '@engine/world/actor/player/player-data';
import { Quest } from '@engine/world/actor/player/quest';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A quest's own client state and its progress, through a login from a save written before quest varps existed, a
 * change, a relog and a quest finished in one step:
 * - the varps a quest derives from its saved progress and metadata reach the client at login and after a change,
 *   and come back after a relog although nothing but the quest's state is saved;
 * - the mini tutorial's old quest entry leaves the quest list on load (it held Demon Slayer's line) and its stage
 *   is kept in the saved metadata;
 * - a quest set straight from not started to complete is completed: the scroll, the points, the green line.
 */
describe("a quest's state across a relog", () => {
    const SEED = 47;
    const QUEST_TAB_SIDEBAR = 2;
    const VARP_QUEST = 'test:varp_quest';
    const INSTANT_QUEST = 'test:instant_quest';
    /** The Restless Ghost's open-coffin varbit (in varp 728), and a whole varp (Ernest's maze doors, 668). */
    const COFFIN_VARBIT = 2129;
    const COFFIN_VARP = 728;
    const DOORS_VARP = 668;
    const QUEST_POINTS_VARP = 101;
    /** Lines the classic quests do not use yet: The Restless Ghost and Imp Catcher. */
    const VARP_QUEST_LINE = 31;
    const INSTANT_QUEST_LINE = 34;
    const DEMON_SLAYER_LINE = 28;
    const COOKS_ASSISTANT_LINE = 27;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const coffinOpen = async () => getVarbitMorphIndex(COFFIN_VARBIT, { [COFFIN_VARP]: (await player.varp(COFFIN_VARP)).value });
    const doors = async () => (await player.varp(DOORS_VARP)).value;

    const questLine = async (child: number) => {
        await player.openTab(QUEST_TAB_SIDEBAR);
        await time.advance(2);
        const all = Object.values((await player.interfaces()).widgets).flat();
        return all.find(widget => widget?.id === ((widgets.questTab << 16) | child));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        questMap[VARP_QUEST] = new Quest({
            id: VARP_QUEST,
            questTabId: VARP_QUEST_LINE,
            name: 'Varp Quest',
            points: 1,
            journalHandler: { 0: 'Not started.', 10: 'Under way.', complete: 'Done.' },
            onComplete: { questCompleteWidget: { rewardText: [] } },
            varps: quest => [
                { varbit: COFFIN_VARBIT, value: quest.progress === 0 ? 0 : 1 },
                { varp: DOORS_VARP, value: quest.metadata.doors ?? 0 },
            ],
        });
        questMap[INSTANT_QUEST] = new Quest({
            id: INSTANT_QUEST,
            questTabId: INSTANT_QUEST_LINE,
            name: 'Instant Quest',
            points: 2,
            journalHandler: { complete: 'Done at once.' },
            onComplete: { questCompleteWidget: { rewardText: ['Nothing at all'] } },
        });
        const before = JSON.parse(readFileSync('src/harness/fixtures/saves/before-quest-varps.json', 'utf8')) as PlayerSave;
        scene.placePlayer({ save: before });
        ({ player, time } = await scene.begin());
    });

    afterAll(async () => {
        delete questMap[VARP_QUEST];
        delete questMap[INSTANT_QUEST];
        await scene.destroy();
    });

    describe('logging in from a save written before quest varps', () => {
        it("sends the quest's varbit and varp, worked out from its saved progress and metadata", async () => {
            expect(await coffinOpen()).toBe(1);
            expect(await doors()).toBe(5);
        });

        it("shows Cook's Assistant's quest point at login", async () => {
            expect((await player.varp(QUEST_POINTS_VARP)).value).toBe(1);
        });

        it("takes the tutorial's old entry out of the quest list and keeps its stage", () => {
            const ids = server().quests.map(quest => quest.questId);
            expect(ids).toEqual(expect.arrayContaining(['rs:cooks_assistant', VARP_QUEST]));
            expect(ids).not.toContain('tyn:goblin_diplomacy');
            expect(server().savedMetadata.tutorialProgress).toBe(5);
        });

        it("leaves Demon Slayer's line to Demon Slayer", () => {
            const onTheLine = Object.values<Quest>(questMap).filter(quest => quest.questTabId === DEMON_SLAYER_LINE);
            expect(onTheLine.map(quest => quest.id)).toEqual(['rs:demon_slayer']);
        });
    });

    describe('after the quest changes and the player relogs', () => {
        beforeAll(async () => {
            server().getQuest(VARP_QUEST).metadata.doors = 9;
            server().sendQuestVarps(VARP_QUEST);
            await time.advance(2);
        });

        it('sends the change at once', async () => {
            expect(await doors()).toBe(9);
        });

        it('has the same state after a relog, with only the quest saved', async () => {
            await scene.relog(time);
            await time.advance(2);
            expect(await coffinOpen()).toBe(1);
            expect(await doors()).toBe(9);
            const saved = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8')) as PlayerSave;
            const ids = saved.questList.map(quest => quest.questId);
            expect(ids).toEqual(expect.arrayContaining(['rs:cooks_assistant', VARP_QUEST]));
            expect(ids).not.toContain('tyn:goblin_diplomacy');
            expect(saved.savedMetadata.tutorialProgress).toBe(5);
        });
    });

    describe('a quest set straight from not started to complete', () => {
        let scroll: string[];

        beforeAll(async () => {
            server().setQuestProgress(INSTANT_QUEST, 'complete');
            await time.advance(2);
            scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
        });

        it('is complete', () => {
            expect(server().getQuest(INSTANT_QUEST)).toMatchObject({ progress: 'complete', complete: true });
        });

        it('shows the quest scroll', () => {
            expect(scroll).toContain('You have completed Instant Quest!');
        });

        it("counts its points with Cook's Assistant's", async () => {
            expect((await player.varp(QUEST_POINTS_VARP)).value).toBe(3);
        });

        it('keeps the quest points over a relog', async () => {
            await scene.relog(time);
            await time.advance(2);
            expect((await player.varp(QUEST_POINTS_VARP)).value).toBe(3);
        });

        it("turns its line the green of a completed quest, Cook's Assistant's", async () => {
            server().interfaceState.closeAllSlots();
            await time.advance(1);
            const cooks = (await questLine(COOKS_ASSISTANT_LINE))?.color;
            expect(cooks).toBeDefined();
            expect((await questLine(INSTANT_QUEST_LINE))?.color).toBe(cooks);
        });
    });
});
