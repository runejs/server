// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { TOTEM_JOURNAL } from './journal';
import { LOCK, pressesLock, triesLockedDoor } from './mansion';
import { landsBesideBlock } from './parcels';
import { QUEST_ID, Stage, TOTEM, hasFound, totemVarps } from './stages';

const playerAt = (progress: QuestKey, { thieving = 1, holds = '' } = {}) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: {} };
    const letters: string[] = [];
    const lines: string[] = [];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        skills: { thieving: { levelForExp: thieving } },
        inventory: { has: (key: string) => key === holds },
        bank: { has: () => false },
        interfaceState: { openWidget: () => undefined, closeAllSlots: () => undefined },
        modifyWidget: (_: number, { childId, text }: { childId: number; text: string }) => {
            letters[(LOCK.letters as readonly number[]).indexOf(childId)] = text;
        },
        sendMessage: (line: string) => lines.push(line),
    } as unknown as Player;
    return { player, quest, letters, lines };
};
const pageOf = (progress: QuestKey, has: Parameters<typeof playerAt>[1] = {}, metadata = {}): string => {
    const { player, quest } = playerAt(progress, has);
    Object.assign(quest.metadata, metadata);
    const page = TOTEM_JOURNAL[progress]!;
    return typeof page === 'function' ? (page(player) as string) : page;
};

describe('Tribal Totem', () => {
    it("holds Lost City's varp 200", () => {
        const at = (progress: QuestKey) => {
            const { player, quest } = playerAt(progress);
            return totemVarps(quest as never, player);
        };
        expect([at(Stage.delivered), at('complete')]).toEqual([[{ varp: 200, value: 3 }], [{ varp: 200, value: 5 }]]);
    });

    it('has a page of the journal for every stage, and for what has been found out in the mansion', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(pageOf(stage)).toMatch(/\w/);
            expect(pageOf(stage)).not.toMatch(/undefined/);
        }
        expect(pageOf(Stage.notStarted, { thieving: 20 })).toContain('<col=800000>Level 21 Thieving</col>');
        expect(pageOf(Stage.notStarted, { thieving: 21 })).toContain('<str>Level 21 Thieving</str>');
        expect(pageOf(Stage.insideMansion)).toContain('I need to find the combination');
        expect(pageOf(Stage.insideMansion, {}, { openedLock: true })).toContain('and return it!');
        expect(pageOf(Stage.insideMansion, { holds: TOTEM }, { openedLock: true })).toContain('for helping his tribe');
    });

    it('opens the lock at KURT alone, turned either way round', async () => {
        const { player, letters, lines } = playerAt(Stage.insideMansion);
        const press = (buttonId: number, times = 1) => {
            for (let time = 0; time < times; time++) {
                pressesLock({ player, buttonId, widgetId: LOCK.widgetId } as never);
            }
        };
        await triesLockedDoor({ player } as never);
        expect(letters.join('')).toBe('AAAA');
        press(LOCK.enter);
        expect([lines.at(-1), hasFound(player, 'openedLock')]).toEqual(['This combination is incorrect.', false]);
        await triesLockedDoor({ player } as never);
        press(LOCK.forth[0], 10);
        press(LOCK.back[1], 6);
        press(LOCK.forth[2], 17);
        press(LOCK.back[3], 7);
        expect(letters.join('')).toBe('KURT');
        press(LOCK.enter);
        expect([lines.at(-1), hasFound(player, 'openedLock')]).toEqual(['The combination seems correct!', true]);
    });

    it('sends to the depot until the crate is delivered, then into the mansion, and nowhere in the end', () => {
        const lands = (progress: QuestKey) => landsBesideBlock(playerAt(progress).player)?.x;
        expect([0, 1, 2, 3, 4, 'complete' as const].map(lands)).toEqual([2649, 2649, 2649, 2638, 2638, undefined]);
    });
});
