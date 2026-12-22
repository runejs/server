import { gameId } from '@engine/config/item-keys';
import {
    ALL_TREES,
    AXES,
    AXE_ITEM,
    CHOP_CYCLE_TICKS,
    MACHETE_ITEM,
    NEST_CHANCE,
    TREES,
    axeFor,
    treeFor,
    treeIds,
} from './woodcutting.constants';

describe('the axes', () => {
    it('are the eight of late 2006, best first', () => {
        expect(AXES.map(axe => axe.itemId)).toEqual([
            AXE_ITEM.dragon,
            AXE_ITEM.rune,
            AXE_ITEM.adamant,
            AXE_ITEM.mithril,
            AXE_ITEM.black,
            AXE_ITEM.steel,
            AXE_ITEM.iron,
            AXE_ITEM.bronze,
        ]);
    });

    it('need the levels of late 2006, with the dragon axe at 61 since August', () => {
        expect(AXES.map(axe => axe.level)).toEqual([61, 41, 31, 21, 11, 6, 1, 1]);
    });

    it('are the real axes, not the battleaxes', () => {
        expect(AXE_ITEM.iron).toBe(gameId('rs:iron_axe'));
        expect(AXE_ITEM.iron).not.toBe(gameId('rs:iron_battleaxe'));
        expect(AXE_ITEM.steel).toBe(gameId('rs:steel_axe'));
    });

    it('each swing their own animation', () => {
        expect(new Set(AXES.map(axe => axe.animationId)).size).toBe(AXES.length);
    });

    it('are each of a metal of their own, for the odds', () => {
        expect(AXES.map(axe => axe.itemId)).toEqual(AXES.map(axe => AXE_ITEM[axe.metal]));
    });

    it('find an axe by item', () => {
        expect(axeFor(AXE_ITEM.black)?.level).toBe(11);
        expect(axeFor(gameId('rs:iron_battleaxe'))).toBeUndefined();
    });
});

describe('the trees', () => {
    const byName = Object.fromEntries(TREES.map(tree => [tree.name, tree]));

    it('need the levels of late 2006', () => {
        expect(Object.fromEntries(TREES.map(tree => [tree.name, tree.level]))).toEqual({
            Tree: 1,
            'Dead tree': 1,
            'Achey Tree': 1,
            Oak: 15,
            Willow: 30,
            Teak: 35,
            'Dramen tree': 36,
            'Maple tree': 45,
            'Hollow tree': 45,
            Mahogany: 50,
            Yew: 60,
            'Magic tree': 75,
        });
    });

    it('give the experience of late 2006', () => {
        expect(Object.fromEntries(TREES.map(tree => [tree.name, tree.experience]))).toEqual({
            Tree: 25,
            'Dead tree': 25,
            'Achey Tree': 25,
            Oak: 37.5,
            Willow: 67.5,
            Teak: 85,
            'Dramen tree': 0,
            'Maple tree': 100,
            'Hollow tree': 82.5,
            Mahogany: 125,
            Yew: 175,
            'Magic tree': 250,
        });
    });

    it('name a log for every tree', () => {
        expect(TREES.map(tree => tree.logs)).toEqual([
            'rs:logs',
            'rs:charcoal',
            'rs:achey_logs',
            'rs:oak_logs',
            'rs:willow_logs',
            'rs:teak_logs',
            'rs:dramen_branch',
            'rs:maple_logs',
            'rs:bark',
            'rs:mahogany_logs',
            'rs:yew_logs',
            'rs:magic_logs',
        ]);
    });

    it('always fell a normal tree and one in eight of the rest', () => {
        expect(byName.Tree.fallChance).toBe(1);
        expect(byName['Achey Tree'].fallChance).toBe(1);
        expect(byName.Oak.fallChance).toBe(1 / 8);
        expect(byName['Magic tree'].fallChance).toBe(1 / 8);
    });

    it('never fell the dramen tree', () => {
        expect(byName['Dramen tree'].fallChance).toBe(0);
    });

    it('list each standing tree once', () => {
        const ids = treeIds();
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('map every tree that falls to a stump', () => {
        for (const tree of TREES.filter(candidate => candidate.fallChance > 0)) {
            for (const stump of tree.objects.values()) {
                expect(stump).toBeGreaterThan(0);
            }
        }
    });

    it('lists the dramen tree, which has no stump', () => {
        expect(byName['Dramen tree'].objects.get(1292)).toBeNull();
    });

    it('include dead trees as normal trees', () => {
        expect(treeFor(1282)?.name).toBe('Tree');
    });

    it('leave farming patch trees to Farming', () => {
        expect(treeFor(8467)).toBeUndefined();
        expect(treeFor(8487)).toBeUndefined();
    });

    it('know nothing of a stump', () => {
        expect(treeFor(1342)).toBeUndefined();
    });
});

describe("how long a stump stands (Lost City 377's trees.dbrow respawnrate; review woodcutting WC-F7)", () => {
    it.each([
        ['Tree', 120, 199],
        ['Dead tree', 120, 199],
        ['Achey Tree', 120, 199],
        ['Oak', 30, 30],
        ['Willow', 30, 30],
        ['Teak', 30, 30],
        ['Maple tree', 120, 120],
        ['Hollow tree', 86, 86],
        ['Mahogany', 28, 28],
        ['Yew', 200, 200],
        ['Magic tree', 400, 400],
    ])('%s: %i to %i ticks on an empty world', (name, low, high) => {
        expect(TREES.find(tree => tree.name === name)!.respawn).toEqual({ low, high });
    });
});

describe('the jungle', () => {
    const jungle = ALL_TREES.filter(tree => tree.tool === 'machete');

    it('is the jungle trees and bushes, cut with a machete', () => {
        expect(jungle.map(tree => tree.name)).toEqual(['Jungle Tree', 'Jungle Bush']);
        expect(MACHETE_ITEM).toBe(975);
    });

    it('is level 10 light jungle worth 32 experience, yielding nothing to carry', () => {
        for (const tree of jungle) {
            expect(tree.level).toBe(10);
            expect(tree.experience).toBe(32);
            expect(tree.logs).toBeNull();
        }
    });

    it('is found by its object ids and always falls to a stump', () => {
        expect(treeFor(4818)?.name).toBe('Jungle Tree');
        expect(treeFor(2892)?.name).toBe('Jungle Bush');
        expect(treeFor(4818)?.objects.get(4818)).toBe(4819);
        expect(jungle.every(tree => tree.fallChance === 1)).toBe(true);
    });

    it('is not among the timber trees', () => {
        expect(TREES.every(tree => tree.tool === 'axe' && tree.logs !== null)).toBe(true);
        expect(treeIds()).toContain(4818);
    });
});

describe('the cycle', () => {
    it('is one swing every four ticks', () => {
        expect(CHOP_CYCLE_TICKS).toBe(4);
    });

    it('shakes a nest loose one log in 256', () => {
        expect(NEST_CHANCE).toBe(1 / 256);
    });
});

describe("the trees' stumps (Lost City 377's trees/*.loc next_loc_stage; review woodcutting WC-F2, WC-F3)", () => {
    const stumpOf = (tree: number): number | null | undefined => treeFor(tree)?.objects.get(tree);

    it.each([
        [1282, 1348],
        [1284, 1345],
        [1291, 1353],
        [1330, 1355],
        [1331, 1355],
        [1332, 1355],
        [1281, 1355],
        [1308, 1344],
        [1307, 1344],
        [1309, 1357],
        [1306, 1342],
    ])('%i falls to %i', (tree, stump) => {
        expect(stumpOf(tree)).toBe(stump);
    });

    it('gives charcoal from the burnt dead tree 1384, falling to 1359', () => {
        expect(treeFor(1384)?.logs).toBe('rs:charcoal');
        expect(treeFor(1384)?.experience).toBe(25);
        expect(stumpOf(1384)).toBe(1359);
    });
});
