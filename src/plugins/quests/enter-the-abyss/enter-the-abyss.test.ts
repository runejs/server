import { PlayerQuest } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import plugin from './enter-the-abyss.plugin';
import { wornGod } from './other-gods';
import { scryTheMine } from './scrying-orb';
import { EMPTY_ORB, FULL_ORB, QUEST_ID, Stage, VARP } from './stages';

jest.mock('@engine/config/item-keys', () => ({ ...jest.requireActual('@engine/config/item-keys'), gameId: (key: string) => key }));

const playerAt = (progress: number, carried: string[]) => {
    const quest = new PlayerQuest(QUEST_ID);
    quest.progress = progress;
    const told: string[] = [];
    const player = {
        getQuest: () => quest,
        inventory: {
            has: (key: string) => carried.includes(key),
            findIndex: (key: string) => carried.indexOf(key),
            set: (slot: number, item: { itemId: string }) => {
                carried[slot] = item.itemId;
            },
        },
        sendMessage: (text: string) => told.push(text),
    } as unknown as Player;
    return { player, quest, carried, told };
};

describe('Enter the Abyss', () => {
    const [quest] = plugin.quests;

    it('is a miniquest: no quest-tab line, no points, no completion scroll', () => {
        expect(quest.questTabId).toBeUndefined();
        expect(quest.points).toBe(0);
        expect(quest.onComplete.questCompleteWidget).toBeUndefined();
    });

    it('keeps its stage in the varp the cache shows the mage by, 4 once done', () => {
        const { player } = playerAt(Stage.notStarted, []);
        const state = new PlayerQuest(QUEST_ID);
        expect(quest.varps!(state, player)).toEqual([{ varp: VARP, value: 0 }]);
        state.progress = Stage.orbDelivered;
        expect(quest.varps!(state, player)).toEqual([{ varp: VARP, value: 3 }]);
        state.progress = 'complete';
        state.complete = true;
        expect(quest.varps!(state, player)).toEqual([{ varp: VARP, value: 4 }]);
    });

    describe('the scrying orb', () => {
        it('fills where it lies on the third different place, and says so once', () => {
            const { player, carried, told } = playerAt(Stage.scrying, ['rs:coins', EMPTY_ORB]);
            scryTheMine(player, 'aubury');
            scryTheMine(player, 'aubury');
            scryTheMine(player, 'sedridor');
            expect(carried).toEqual(['rs:coins', EMPTY_ORB]);
            expect(told).toEqual([]);
            scryTheMine(player, 'cromperty');
            scryTheMine(player, 'distentor');
            expect(carried).toEqual(['rs:coins', FULL_ORB]);
            expect(told).toEqual(['Your scrying orb has absorbed enough teleport information.']);
        });

        it('takes in nothing left behind, or at another stage', () => {
            for (const { player, quest: state } of [playerAt(Stage.scrying, []), playerAt(Stage.orbDelivered, [EMPTY_ORB])]) {
                scryTheMine(player, 'aubury');
                expect(state.metadata.scryedFrom).toBeUndefined();
            }
        });
    });

    it('knows the other gods’ things on a player, and not Zamorak’s', () => {
        const wearing = (...items: string[]) => wornGod({ isItemEquipped: item => items.includes(item as string) });
        expect(wearing('rs:holy_symbol')).toBe('Saradomin');
        expect(wearing('rs:guthix_cape')).toBe('Guthix');
        expect(wearing('rs:zamorak_cape', 'rs:unholy_symbol')).toBeUndefined();
    });
});
