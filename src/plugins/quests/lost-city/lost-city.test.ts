import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { dragonWeaponsRule } from './dragon-weapons';
import { carveStaff, chopDramenTree, spiritDied } from './dramen-tree';
import plugin from './lost-city.plugin';
import { DRAMEN_BRANCH, DRAMEN_STAFF, Stage, stageOf } from './stages';

jest.mock('@engine/config/item-keys', () => ({ ...jest.requireActual('@engine/config/item-keys'), gameId: (key: string) => key }));
jest.mock('@plugins/skills/woodcutting/axes', () => ({ bestAxe: () => ({ animationId: 1 }) }));

/** Every skill of theirs is at `level`. */
const playerAt = (progress: QuestKey, level = 99, pack: string[] = []) => {
    const quest = { progress, complete: progress === 'complete', metadata: {} };
    const told: string[] = [];
    const player = {
        type: 'player',
        getQuest: () => quest,
        setQuestProgress: (_id: string, stage: QuestKey) => {
            quest.progress = stage;
        },
        hasQuestRequirement: () => quest.complete,
        sendMessage: (text: string) => told.push(text),
        showWhenFree: () => Promise.resolve(),
        skills: { getLevel: () => level },
        inventory: {
            findIndex: (key: string) => pack.indexOf(key),
            hasSpace: () => false,
            set: (slot: number, item: { itemId: string }) => {
                pack[slot] = item.itemId;
            },
        },
    } as unknown as Player;
    return { player, quest, told, pack };
};

describe('Lost City', () => {
    it('counts the finished quest as past every stage', () => {
        expect(stageOf(playerAt('complete').player)).toBeGreaterThan(Math.max(...Object.values(Stage)));
        expect(plugin.quests[0].points).toBe(3);
    });

    it('opens the tree to whoever killed its spirit on the quest, and to nobody else', () => {
        for (const [before, after] of [
            [Stage.started, Stage.started],
            [Stage.spokenToShamus, Stage.spiritDefeated],
            [Stage.staffMade, Stage.staffMade],
        ]) {
            const { player, quest } = playerAt(before);
            void spiritDied({ killer: player } as never);
            expect(quest.progress).toBe(after);
        }
    });

    it('asks for level 36 Woodcutting at the Dramen tree', () => {
        const toldAt = (level: number) => {
            const { player, told } = playerAt(Stage.spiritDefeated, level);
            void chopDramenTree({ player } as never);
            return told;
        };
        expect(toldAt(35)).toEqual([
            'You are not a high enough Woodcutting level to chop down this tree.',
            'You need a Woodcutting level of 36.',
        ]);
        expect(toldAt(36)).toEqual(["You don't have space to take a branch."]);
    });

    it('carves a staff at level 31 Crafting, the first of them for the quest', () => {
        const unskilled = playerAt(Stage.treeChopped, 30, [DRAMEN_BRANCH]);
        void carveStaff({ player: unskilled.player } as never);
        expect(unskilled.told).toEqual(['You need at least level 31 Crafting to make this into a staff.']);
        expect(unskilled.pack).toEqual([DRAMEN_BRANCH]);
        const crafter = playerAt(Stage.treeChopped, 31, ['rs:knife', DRAMEN_BRANCH, DRAMEN_BRANCH]);
        void carveStaff({ player: crafter.player } as never);
        expect(crafter.pack).toEqual(['rs:knife', DRAMEN_STAFF, DRAMEN_BRANCH]);
        expect(crafter.quest.progress).toBe(Stage.staffMade);
        const again = playerAt('complete', 31, [DRAMEN_BRANCH]);
        void carveStaff({ player: again.player } as never);
        expect([again.pack, again.quest.progress]).toEqual([[DRAMEN_STAFF], 'complete']);
    });

    it("keeps the market's dragon weapons for those who have done it", () => {
        const refused = (progress: QuestKey, key: string) => dragonWeaponsRule(playerAt(progress).player, { key } as never);
        expect(refused(0, 'rs:dragon_longsword')).toHaveLength(2);
        expect(refused(0, 'rs:dragon_dagger:p++')).toHaveLength(2);
        expect(refused('complete', 'rs:dragon_dagger')).toBeUndefined();
        expect(refused(0, 'rs:dragon_scimitar')).toBeUndefined();
    });
});
