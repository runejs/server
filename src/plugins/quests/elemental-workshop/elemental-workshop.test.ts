// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import rocks from '../../../../data/config/npc-spawns/kandarin/elemental-workshop.json';
import { cutsBook } from './book';
import { shieldRule, usesOnFurnace, usesOnTrough, usesOnWorkbench } from './forge';
import { WORKSHOP_JOURNAL } from './journal';
import { mendsBellows, pullsAirLever, pullsWaterLever } from './machines';
import { QUEST_ID, Stage, type WorkshopState, stateOf, workshopVarps } from './stages';

jest.mock('@plugins/objects/staged-object', () => ({ showStage: jest.fn() }));
/** A unit test loads no items: only the scimitar has a slash here. */
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (itemId: number) =>
        itemId === gameId('rs:rune_scimitar') ? { equipmentData: { weaponInfo: { animations: { attack: { slash: 1 } } } } } : null,
}));

const SKILLED = { level: 99 };
const playerWith = (progress: QuestKey, state: Partial<WorkshopState> = {}, carried: string[] = [], { level } = SKILLED) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } };
    const told: string[] = [];
    const slots: (string | null)[] = [...carried];
    const keyOf = (itemId: number): string => known.find(key => gameId(key) === itemId) ?? String(itemId);
    const known = [...carried, 'rs:slashed_book', 'rs:battered_key', 'rs:a_stone_bowl', 'rs:elemental_metal', 'rs:elemental_shield'];
    const player = {
        quests: [quest],
        getQuest: () => quest,
        setQuestProgress: (_: string, stage: QuestKey) => {
            quest.progress = stage;
            quest.complete = stage === 'complete';
        },
        sendQuestVarps: jest.fn(),
        sendMessage: (line: string) => told.push(line),
        playSound: jest.fn(),
        playAnimation: jest.fn(),
        onLogout: () => () => undefined,
        onLeave: () => () => undefined,
        position: { x: 0, y: 0, level: 0, copy: () => ({ x: 0, y: 0, level: 0 }) },
        inWorld: true,
        metadata: {},
        delayManager: { scriptDelay: async () => undefined },
        skills: {
            getLevel: () => level,
            addExp: jest.fn(),
            mining: { levelForExp: 1 },
            smithing: { levelForExp: 20 },
            crafting: { levelForExp: 1 },
        },
        inventory: {
            has: (key: string) => slots.includes(key),
            hasSpace: () => slots.filter(Boolean).length < 28,
            amount: (key: string) => slots.filter(each => each === key).length,
            findIndex: (key: string) => slots.indexOf(key),
            set: (slot: number, { itemId }: { itemId: number }) => (slots[slot] = keyOf(itemId)),
        },
        giveItem: ({ itemId }: { itemId: number }) => slots.push(keyOf(itemId)),
        removeFirstItem: (key: string) => {
            const slot = slots.indexOf(key);
            slots[slot] = null;
            return slot;
        },
    } as unknown as Player;
    return { player, quest, told, pack: () => slots.filter(Boolean) };
};

describe('Elemental Workshop I', () => {
    it("holds Jagex's bits of varp 299", () => {
        const at = (progress: QuestKey, state?: Partial<WorkshopState>) => {
            const { player, quest } = playerWith(progress, state);
            return workshopVarps(quest as never, player);
        };
        expect(at(Stage.notStarted)).toEqual([{ varp: 299, value: 0 }]);
        // The key found, then through the wall and down: as Old School's transcript has the whole of it, 6 and 8198
        expect(at(Stage.started, { foundKey: true })).toEqual([{ varp: 299, value: 6 }]);
        expect(at(Stage.started, { foundKey: true, beenDown: true, foundNeedle: true })).toEqual([{ varp: 299, value: 8198 }]);
        const allOn = { west: true, east: true, wheelTurns: true, bellowsMended: true, furnaceLit: true, bellowsPump: true };
        expect(at('complete', allOn)).toEqual([{ varp: 299, value: 0b1_0000_0000_0010_1111_1010 }]);
    });

    const cuts = (blade: string, progress: QuestKey) => {
        const { player, told, pack } = playerWith(progress, {}, [blade, 'rs:battered_book']);
        const [knife, book] = [blade, 'rs:battered_book'].map(key => ({ itemId: gameId(key), amount: 1 }));
        cutsBook({ player, usedItem: knife, usedWithItem: book, usedSlot: 0, usedWithSlot: 1 } as never);
        return { told, pack: pack(), found: stateOf(player).foundKey };
    };

    it('has the book cut once it is read, with a knife or a blade that slashes, and by nothing else', () => {
        for (const blade of ['rs:knife', 'rs:rune_scimitar']) {
            expect(cuts(blade, Stage.started)).toEqual({
                told: ['You make a small cut in the spine of the book.', 'Inside you find a small, old, battered key.'],
                pack: [blade, 'rs:slashed_book', 'rs:battered_key'],
                found: true,
            });
        }
        for (const [blade, progress] of [
            ['rs:knife', Stage.notStarted],
            ['rs:logs', Stage.started],
        ] as const) {
            expect(cuts(blade, progress)).toEqual({
                told: ["You don't want to damage the book."],
                pack: [blade, 'rs:battered_book'],
                found: false,
            });
        }
    });

    const pulls = (lever: typeof pullsWaterLever, state: Partial<WorkshopState>) => {
        const { player, told } = playerWith(Stage.started, state);
        lever({ player, object: {} } as never);
        const { west, east, wheelTurns, bellowsPump } = stateOf(player);
        return {
            says: told.slice(1),
            on: Object.entries({ west, east, wheelTurns, bellowsPump }).flatMap(([name, is]) => (is ? [name] : [])),
        };
    };

    it('has the wheel turn when both controls are green, and stops the bellows with it', () => {
        expect(pulls(pullsWaterLever, { west: true })).toEqual({ says: ['You hear the sound of the flow gates resetting.'], on: [] });
        expect(pulls(pullsWaterLever, { west: true, east: true })).toEqual({
            says: ['You hear the sound of a water wheel starting up.'],
            on: ['west', 'east', 'wheelTurns'],
        });
        expect(pulls(pullsWaterLever, { west: true, east: true, wheelTurns: true, bellowsPump: true })).toEqual({
            says: ['You hear the sound of a water wheel coming to a standstill.'],
            on: ['west', 'east'],
        });
    });

    it('has the bellows pump by the wheel, once they are mended', () => {
        expect(pulls(pullsAirLever, { bellowsMended: true })).toEqual({ says: ['Nothing happens, the lever resets itself.'], on: [] });
        expect(pulls(pullsAirLever, { wheelTurns: true })).toEqual({
            says: ['The bellows pump air out of the hole.', 'Looks like they need fixing. You reset the lever.'],
            on: ['wheelTurns'],
        });
        expect(pulls(pullsAirLever, { wheelTurns: true, bellowsMended: true }).on).toEqual(['wheelTurns', 'bellowsPump']);
        expect(pulls(pullsAirLever, { wheelTurns: true, bellowsPump: true })).toEqual({
            says: ['The bellows stop pumping air.'],
            on: ['wheelTurns'],
        });
    });

    it('takes thread and leather for the bellows, and not the needle; and Crafting 20', async () => {
        const kit = ['rs:needle', 'rs:thread', 'rs:leather'];
        const mends = async (carried: string[], level = 20) => {
            const { player, told, pack } = playerWith(Stage.started, {}, carried, { level });
            await mendsBellows({ player } as never);
            return { says: told[0], pack: pack(), mended: stateOf(player).bellowsMended };
        };
        expect(await mends(kit)).toEqual({
            says: 'You stitch the leather over the hole in the bellows.',
            pack: ['rs:needle'],
            mended: true,
        });
        expect(await mends(kit, 19)).toEqual({ says: 'You need a Crafting level of 20 to fix this.', pack: kit, mended: false });
        expect((await mends(kit.slice(1))).says).toBe('You need a piece of leather, some thread and a needle to fix this.');
    });

    it('takes nothing from whoever leaves the bellows or the trough before the movement is through', async () => {
        const gone = async (carried: string[], works: (player: Player) => Promise<void>) => {
            const { player, pack } = playerWith(Stage.started, {}, carried);
            Object.assign(player.delayManager, { scriptDelay: () => Promise.reject(new Error('gone')) });
            await works(player);
            return pack();
        };
        const kit = ['rs:needle', 'rs:thread', 'rs:leather'];
        expect(await gone(kit, player => mendsBellows({ player } as never))).toEqual(kit);
        const bowl = { itemId: gameId('rs:a_stone_bowl'), amount: 1 };
        expect(await gone(['rs:a_stone_bowl'], player => usesOnTrough({ player, item: bowl } as never))).toEqual(['rs:a_stone_bowl']);
    });

    const LOAD = ['rs:elemental_ore', 'rs:coal', 'rs:coal', 'rs:coal', 'rs:coal'];
    const intoFurnace = async (used: string, state: Partial<WorkshopState>, carried: string[], level?: number) => {
        const { player, told, pack } = playerWith(Stage.started, state, carried, { level: level ?? 20 });
        await usesOnFurnace({ player, item: { itemId: gameId(used), amount: 1 } } as never);
        return { says: told[told.length - 1], pack: pack(), xp: (player.skills.addExp as jest.Mock).mock.calls };
    };

    it('smelts the ore with four heaps of coal in a furnace that is lit and blown', async () => {
        const hot = { furnaceLit: true, bellowsPump: true };
        expect(await intoFurnace('rs:elemental_ore', hot, LOAD)).toEqual({
            says: 'You retrieve a bar of elemental metal.',
            pack: ['rs:elemental_metal'],
            xp: [['smithing', 7.5]],
        });
        const refused: [Partial<WorkshopState>, string[], string, number?][] = [
            [{}, LOAD, 'The furnace is cold and useless for anything.'],
            [{ furnaceLit: true }, LOAD, 'The furnace needs to be hotter to be of any use.'],
            [hot, LOAD.slice(1), 'You need four heaps of coal to smelt elemental ore.'],
            [hot, LOAD, 'You need a smithing level of 20 to smelt elemental ore.', 19],
        ];
        for (const [state, carried, says, level] of refused) {
            const pack = carried === LOAD ? LOAD : ['rs:elemental_ore', ...carried.slice(1)];
            expect(await intoFurnace('rs:elemental_ore', state, pack, level)).toEqual({ says, pack, xp: [] });
        }
    });

    it('is not lit with a tinderbox', async () => {
        const tinder = (state: Partial<WorkshopState>) => intoFurnace('rs:tinderbox', state, ['rs:tinderbox']);
        expect((await tinder({})).says).toBe('The tinderbox cannot make a spark large enough to light this.');
        expect((await tinder({ furnaceLit: true })).says).toBe('The furnace is so hot it will destroy almost anything put in it.');
    });

    it('lights the furnace with lava, and the bowl is empty again', async () => {
        const { player, told, pack } = playerWith(Stage.started, {}, ['rs:a_stone_bowl:2889']);
        await usesOnFurnace({ player, item: { itemId: gameId('rs:a_stone_bowl:2889'), amount: 1 } } as never);
        expect([told, pack(), stateOf(player).furnaceLit]).toEqual([
            ['You empty the lava into the furnace.', 'The furnace bursts to life.'],
            ['rs:a_stone_bowl'],
            true,
        ]);
    });

    it('makes the shield with a hammer and either book, and is done with the first', async () => {
        for (const book of ['rs:slashed_book', 'rs:battered_book']) {
            for (const progress of [Stage.started, 'complete'] as const) {
                const { player, pack, quest } = playerWith(progress, {}, ['rs:elemental_metal', 'rs:hammer', book]);
                await usesOnWorkbench({ player, item: { itemId: gameId('rs:elemental_metal'), amount: 1 } } as never);
                expect([pack(), quest.progress]).toEqual([['rs:hammer', book, 'rs:elemental_shield'], 'complete']);
            }
        }
    });

    it('keeps the shield off the arm of whoever has not finished', () => {
        const refused = (progress: QuestKey, key: string) => shieldRule(playerWith(progress).player, { key } as never);
        expect(refused(Stage.started, 'rs:elemental_shield')).toHaveLength(1);
        expect(refused('complete', 'rs:elemental_shield')).toBeUndefined();
        expect(refused(Stage.started, 'rs:bronze_sq_shield')).toBeUndefined();
    });

    it('has 47 rocks, no two on one tile', () => {
        const tiles = rocks.map(({ spawn_x, spawn_y }) => `${spawn_x},${spawn_y}`);
        expect([tiles.length, new Set(tiles).size]).toEqual([47, 47]);
    });

    it('has a page of the journal for every stage, that tells what is done below', () => {
        const pages = WORKSHOP_JOURNAL as Record<string, string | ((player: Player) => string)>;
        const page = (progress: QuestKey, state?: Partial<WorkshopState>, carried?: string[]): string => {
            const text = pages[progress];
            return typeof text === 'string' ? text : text(playerWith(progress, state, carried).player);
        };
        expect(Object.keys(pages)).toHaveLength(3);
        expect(page(Stage.notStarted)).toContain('<str>Level 20 Smithing</str>');
        expect(page(Stage.started)).not.toContain('key hidden');
        expect(page(Stage.started, { foundKey: true })).toContain('key hidden under the leather binding.');
        const down = { foundKey: true, beenDown: true };
        expect(page(Stage.started, down)).toContain('There is obviously lots to do here.');
        const all = page(Stage.started, { ...down, wheelTurns: true, bellowsMended: true, furnaceLit: true }, ['rs:elemental_metal']);
        for (const line of ['the waterwheel', 'The bellows', 'I lit the furnace', 'All I need to do now is make the shield.']) {
            expect(all).toContain(line);
        }
        expect(page('complete')).toContain('QUEST COMPLETE!');
    });
});
