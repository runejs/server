// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { HERDER_JOURNAL } from './journal';
import { cries } from './sheep';
import { FLOCKS, QUEST_ID, Sheep, Stage, allAreBurnt, goesFrom, herderVarps, setSheep, stageOf, stateOfSheep } from './stages';

const playerAt = (progress: QuestKey, sheep?: number[], carried: string[] = []) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: sheep ? { sheep } : {} };
    const player = {
        quests: [quest],
        getQuest: () => quest,
        sendQuestVarps: () => undefined,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        inventory: { has: (key: string) => carried.includes(key) },
    } as unknown as Player;
    return { player, quest };
};

describe('Sheep Herder', () => {
    it("holds Jagex's varps 60 and 61, three bits a sheep from the second on", () => {
        const at = (progress: QuestKey, sheep?: number[]) => {
            const { player, quest } = playerAt(progress, sheep);
            return herderVarps(quest as never, player).map(each => each.value);
        };
        expect(at(Stage.needsSuit)).toEqual([1, 0]);
        expect(at(Stage.herdsSheep, [Sheep.penned, Sheep.roams, Sheep.fed, Sheep.roams])).toEqual([2, 2 + 256]);
        // The sum Lost City asks for when all are burnt
        expect(
            at(
                'complete',
                FLOCKS.map(() => Sheep.burnt),
            ),
        ).toEqual([3, 7020]);
    });

    it('notes each kind for itself, and is through with the last', () => {
        const { player } = playerAt(Stage.herdsSheep);
        for (const flock of FLOCKS) {
            expect(allAreBurnt(player)).toBe(false);
            setSheep(player, flock, Sheep.burnt);
            expect(stateOfSheep(player, flock)).toBe(Sheep.burnt);
        }
        expect(allAreBurnt(player)).toBe(true);
    });

    it('goes on from its own stage alone', () => {
        const after = (progress: QuestKey) => {
            const { player } = playerAt(progress);
            goesFrom(player, Stage.needsSuit, Stage.herdsSheep);
            return stageOf(player);
        };
        expect([Stage.notStarted, Stage.needsSuit, 'complete' as const].map(after)).toEqual([0, 2, 3]);
    });

    it('has the sheep cry every 20 to 39 ticks, heard with the word, until it is gone', async () => {
        const waits: number[] = [];
        const npc = {
            exists: true,
            say: jest.fn(),
            playSound: jest.fn(),
            resumeWandering: jest.fn(),
            tickQueue: {
                requestTicks: async ({ ticks }: { ticks: number }) => {
                    waits.push(ticks);
                    npc.exists = waits.length < 2000;
                },
            },
        };
        await cries({ npc: npc as unknown as Npc });
        expect([Math.min(...waits), Math.max(...waits)]).toEqual([20, 39]);
        expect(npc.say.mock.calls.every(([word]) => word === 'Baa')).toBe(true);
        expect(npc.playSound).toHaveBeenCalledTimes(npc.say.mock.calls.length);
        expect(new Set(npc.playSound.mock.calls.flat())).toEqual(new Set(['rs:sound/sheepcall1']));
    });

    const page = (stage: QuestKey, sheep?: number[], carried?: string[]): string => {
        const text = (HERDER_JOURNAL as Record<string, string | ((player: Player) => string)>)[stage];
        return typeof text === 'string' ? text : text(playerAt(stage, sheep, carried).player);
    };

    it('has a page of the journal for every stage, and tells how far each sheep has come', () => {
        const stages = [...Object.values(Stage), 'complete' as const];
        expect(Object.keys(HERDER_JOURNAL)).toHaveLength(stages.length);
        for (const stage of stages) {
            expect(page(stage)).toMatch(/\w/);
        }
        const text = page(Stage.herdsSheep, [Sheep.burnt, Sheep.penned, Sheep.fed, Sheep.roams], ['rs:sheep_bones_3']);
        expect(text).toContain('<str>I have killed the first sheep and incinerated its bones.</str>');
        expect(text).toContain('I have herded the second sheep to the pen.');
        expect(text).toContain('I have killed the third sheep. Now I must\nincinerate its');
        expect(text).toContain('I must find the fourth sheep and herd it to the pen.');
        const all = FLOCKS.map(() => Sheep.burnt);
        expect(page(Stage.herdsSheep, all)).toContain('reward he has promised me for my hard work.');
    });
});
