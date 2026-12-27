import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { roaldOnDrezel } from './king-roald';
import { studyMonument, takeFromMonument, useOnMonument } from './monuments';
import plugin from './priest-in-peril.plugin';
import { COMPLETE, ESSENCES, GOLDEN_KEY, IRON_KEY, Stage, TEMPLE_GUARDIAN, VARP, stageOf } from './stages';
import { guardianAttackRule } from './temple-guardian';

jest.mock('@engine/config/item-keys', () => ({ ...jest.requireActual('@engine/config/item-keys'), gameId: (key: string) => key }));
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (key: string) => ({ gameId: key, name: key }),
}));
const hits: { damage: number; delay?: number }[] = [];
jest.mock('@plugins/combat/core/hits', () => ({
    ...jest.requireActual('@plugins/combat/core/hits'),
    dealDamage: (_target: unknown, hit: { damage: number; delay?: number }) => hits.push(hit),
}));

const playerAt = (progress: QuestKey, metadata: Record<string, unknown> = {}, pack: (string | null)[] = []) => {
    const quest = { progress, complete: progress === 'complete', metadata };
    const told: string[] = [];
    const shown: { item: string; verse: string } = { item: '', verse: '' };
    const items = pack.map(itemId => (itemId ? { itemId, amount: 1 } : null));
    const player = {
        getQuest: () => quest,
        sendMessage: (text: string) => told.push(text),
        playAnimation: () => undefined,
        outgoingPackets: { setItemOnWidget: (_widget: number, _child: number, item: string) => (shown.item = item) },
        modifyWidget: (_widget: number, { text }: { text: string }) => (shown.verse = text),
        interfaceState: { openWidget: () => undefined },
        inventory: {
            items,
            has: (key: string) => items.some(item => item?.itemId === key),
            findIndex: (key: string) => items.findIndex(item => item?.itemId === key),
            set: (slot: number, item: { itemId: string; amount: number } | null) => {
                items[slot] = item;
            },
        },
        bank: { has: () => false },
        giveItem: ({ itemId }: { itemId: string }) => {
            items[items.findIndex(item => !item)] = { itemId, amount: 1 };
            return true;
        },
    } as unknown as Player;
    return { player, quest, told, shown, items };
};

const MONUMENTS = [3493, 3494, 3495, 3496, 3497, 3498, 3499];
const on = (player: Player, objectId: number, itemId?: string) => ({ player, object: { objectId }, item: { itemId } }) as never;

describe('Priest in Peril', () => {
    const [quest] = plugin.quests;

    it('keeps its stage in the varp, an essence a stage, and 60 once done', () => {
        expect(ESSENCES).toBe(50);
        const { player, quest: state } = playerAt(37);
        expect(quest.varps!(state as never, player)).toEqual([{ varp: VARP, value: 37 }]);
        expect(quest.varps!(playerAt('complete').quest as never, player)).toEqual([{ varp: VARP, value: COMPLETE }]);
    });

    it('gives King Roald something to say of it at every stage until it is done', () => {
        for (const stage of [...Object.values(Stage), 11, 59]) {
            expect(roaldOnDrezel(playerAt(stage).player)?.length).toBeGreaterThan(0);
        }
        expect(roaldOnDrezel(playerAt('complete').player)).toBeNull();
    });

    it('lets the Temple guardian be fought only while the voices want him dead, and not with magic', () => {
        const guardian = { type: 'npc', key: TEMPLE_GUARDIAN } as never;
        const refusal = (progress: QuestKey, means: 'magic' | 'other') =>
            guardianAttackRule(playerAt(progress).player, guardian, means, 'click');
        for (const stage of [Stage.notStarted, Stage.started, Stage.killedDog]) {
            expect(refusal(stage, 'other')).toBe('You have no reason to attack a helpless dog!');
        }
        expect(refusal(Stage.agreedToKillDog, 'other')).toBeUndefined();
        expect(refusal(Stage.agreedToKillDog, 'magic')).toBe('Your spells do not seem to affect it.');
        for (const stage of [Stage.returnToDrezel, Stage.bringEssence, 'complete' as const]) {
            expect(refusal(stage, 'other')).toBe("I'd better not make the King mad at me again!");
        }
        expect(guardianAttackRule(playerAt(0).player, { type: 'npc', key: 'rs:rat' } as never, 'other', 'click')).toBeUndefined();
    });

    describe('the monuments', () => {
        it('hold seven different gifts for each player, the iron key at another one for each draw', () => {
            const keys = new Set<number>();
            for (let layout = 0; layout < MONUMENTS.length; layout++) {
                const { player, shown } = playerAt(Stage.findKey, { layout });
                const gifts = MONUMENTS.map(id => {
                    studyMonument(on(player, id));
                    return shown.item;
                });
                expect(new Set(gifts).size).toBe(MONUMENTS.length);
                keys.add(gifts.indexOf(IRON_KEY));
            }
            expect(keys.size).toBe(MONUMENTS.length);
        });

        it('draw once, and keep to it', () => {
            const { player, quest: state, shown } = playerAt(Stage.findKey);
            studyMonument(on(player, 3493));
            const [first, layout] = [shown.item, state.metadata.layout];
            studyMonument(on(player, 3493));
            expect([shown.item, state.metadata.layout]).toEqual([first, layout]);
        });

        /** The monument with the iron key, for the player's draw. */
        const keysMonument = ({ player, shown }: ReturnType<typeof playerAt>): number =>
            MONUMENTS.find(id => {
                studyMonument(on(player, id));
                return shown.item === IRON_KEY;
            })!;

        it('give the iron key for the golden one, again to one who lost it, and not to one who has it', async () => {
            const at = playerAt(Stage.findKey, { layout: 4 }, [GOLDEN_KEY]);
            const monument = keysMonument(at);
            await useOnMonument(on(at.player, monument, GOLDEN_KEY));
            expect(at.items.map(item => item?.itemId)).toEqual([IRON_KEY]);
            studyMonument(on(at.player, monument));
            expect(at.shown.item).toBe(GOLDEN_KEY);
            at.items.push({ itemId: GOLDEN_KEY, amount: 1 });
            await useOnMonument(on(at.player, monument, GOLDEN_KEY));
            expect(at.told.at(-1)).toBe('You have already swapped the golden key for the iron key.');
            at.items[0] = null;
            await useOnMonument(on(at.player, monument, GOLDEN_KEY));
            expect(at.items.map(item => item?.itemId ?? null)).toContain(IRON_KEY);
        });

        it('hurt for 2, a tick later, whoever takes from them, and are left in peace once Drezel is free', () => {
            hits.length = 0;
            const looking = playerAt(Stage.findKey, { layout: 4 });
            const monument = keysMonument(looking);
            takeFromMonument(on(looking.player, monument));
            expect(looking.told).toEqual([
                'You try and take the key from the monument...',
                'A holy power prevents you stealing from the monument!',
            ]);
            expect(hits).toEqual([{ damage: 2, delay: 1 }]);
            const later = playerAt(Stage.meetBelow);
            takeFromMonument(on(later.player, monument));
            studyMonument(on(later.player, monument));
            expect(later.told).toEqual(['It would be wrong to dishonour this monument.', 'A monument dedicated to the fallen.']);
            expect(hits).toHaveLength(1);
        });
    });

    it('counts a stage of the varp as done only once it is', () => {
        expect(stageOf(playerAt('complete').player)).toBe(COMPLETE);
    });
});
