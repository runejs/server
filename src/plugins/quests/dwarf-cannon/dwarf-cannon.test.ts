import type { ButtonAction } from '@engine/action/pipe/button.action';
import { gameId } from '@engine/config/item-keys';
import { PlayerQuest, type QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { CANNON_JOURNAL } from './journal';
import { WINDOW, pressesPart } from './repair';
import { COMPLETE, QUEST_ID, RAILINGS, REMAINS, Stage, allAreMended, cannonVarps, mends, stageOf, worksOf } from './stages';

jest.mock('@engine/world/task', () => ({ schedule: () => Promise.resolve() }));

const playerAt = (progress: QuestKey, carried: string[] = []) => {
    const quest = Object.assign(new PlayerQuest(QUEST_ID), { progress, complete: progress === 'complete' });
    const told: string[] = [];
    const movements: number[] = [];
    let isOpen = true;
    const player = {
        quests: [quest],
        inWorld: true,
        getQuest: () => quest,
        setQuestProgress: (_: string, to: QuestKey) => (quest.progress = to),
        sendQuestVarps: () => undefined,
        sendMessage: (line: string) => told.push(line),
        inventory: { has: (key: string | number) => carried.some(each => each === key || gameId(each) === key) },
        interfaceState: { findWidget: () => (isOpen ? {} : null), closeAllSlots: () => (isOpen = false) },
        outgoingPackets: { playWidgetAnimation: (_widget: number, _child: number, movement: number) => movements.push(movement) },
    } as unknown as Player;
    return { player, quest, told, movements, isOpen: () => isOpen };
};
const varps = ({ player, quest }: ReturnType<typeof playerAt>): Record<string, number> =>
    Object.fromEntries(cannonVarps(quest, player).map(each => ['varp' in each ? `varp ${each.varp}` : each.varbit, each.value]));

describe('Dwarf Cannon', () => {
    it('is varp 0, where the cache reads 3 for the remains and 8 for the whole cannon', () => {
        expect([Stage.hasBeenUp, Stage.mendedCannon]).toEqual([3, 8]);
        expect(varps(playerAt(Stage.hasBeenUp))['varp 0']).toBe(3);
        expect(varps(playerAt('complete'))['varp 0']).toBe(COMPLETE);
    });

    it('has a railing whole once it is mended, and all six for whoever is further on', () => {
        const begun = playerAt(Stage.fixesRailings);
        mends(begun.player, RAILINGS[2]);
        const railings = [2240, 2241, 2242, 2243, 2244, 2245];
        expect(railings.map(varbit => varps(begun)[varbit])).toEqual([0, 0, 1, 0, 0, 0]);
        expect(allAreMended(begun.player)).toBe(false);
        for (const each of [playerAt(Stage.checksTower), playerAt('complete')]) {
            expect(railings.every(varbit => varps(each)[varbit] === 1)).toBe(true);
        }
    });

    it('tells of the remains in the journal while they are carried, and of the tower while they are not', () => {
        const page = CANNON_JOURNAL[Stage.hasBeenUp] as (player: Player) => string;
        expect(page(playerAt(Stage.hasBeenUp, [REMAINS]).player)).toContain('Gilob.');
        expect(page(playerAt(Stage.hasBeenUp).player)).toContain('the watchtower');
    });

    describe('the works of the cannon', () => {
        const [WRENCH, PLIERS, HOOK] = WINDOW.tools;
        const { safety, spring, gear } = WINDOW.parts;
        const presses = async (at: ReturnType<typeof playerAt>, ...buttons: number[]) => {
            for (const buttonId of buttons) {
                await pressesPart({ player: at.player, widgetId: WINDOW.widgetId, buttonId } as ButtonAction);
            }
        };

        it('are mended by the pliers on the switch, the hook on the spring and the wrench on the gear', async () => {
            const at = playerAt(Stage.hasToolkit);
            await presses(at, PLIERS, safety, HOOK, spring, WRENCH);
            expect(varps(at)).toMatchObject({ 2235: 1, 2236: 0, 2237: 0, 2238: 0, 2239: 1 });
            expect(stageOf(at.player)).toBe(Stage.hasToolkit);
            await presses(at, gear);
            // Each begins as the one before it ends: from the trembling works to the gear with the spring
            expect(at.movements).toEqual([3200, 4155, 3205]);
            expect([stageOf(at.player), at.isOpen(), at.told]).toEqual([
                Stage.mendedCannon,
                false,
                ["Well done! You've fixed the cannon! Better go and tell Captain Lawgof."],
            ]);
        });

        it.each<[string, number[], string]>([
            ['no tool', [gear], 'You need to select a tool first.'],
            ['the pliers on the spring', [PLIERS, spring], 'This is the wrong tool to fix this part.'],
            ['the wrench on the switch', [WRENCH, safety], 'This is the wrong tool to fix this part.'],
        ])('take nothing from %s', async (_, buttons, line) => {
            const at = playerAt(Stage.hasToolkit);
            await presses(at, ...buttons);
            expect([at.told, at.movements, worksOf(at.player).safetyIsOn, worksOf(at.player).springIsSet]).toEqual([
                [line],
                [],
                true,
                false,
            ]);
        });

        it.each<[string, number[], number[]]>([
            ['the safety on and no spring', [WRENCH, gear], []],
            ['the spring set and the safety on', [HOOK, spring, WRENCH, gear], [3202, 3197]],
            ['the safety off and no spring', [PLIERS, safety, WRENCH, gear], [3200, 3204]],
            ['the safety turned back', [PLIERS, safety, HOOK, spring, PLIERS, safety, WRENCH, gear], [3200, 4155, 3199, 3197]],
        ])('are not mended by the gear with %s', async (_, buttons, movements) => {
            const at = playerAt(Stage.hasToolkit);
            await presses(at, ...buttons);
            expect(at.movements).toEqual(movements);
            expect([stageOf(at.player), at.isOpen(), at.told]).toEqual([Stage.hasToolkit, true, []]);
        });
    });
});
