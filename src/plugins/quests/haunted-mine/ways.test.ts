// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dropFungus, takenFromTheMine, turnToAshes } from './fungus';
import { GLOWING_FUNGUS, inTheMine } from './stages';
import { LADDERS, TUNNELS } from './ways';

/** Where the 435 map has each ladder of the mine. */
const STANDS: Record<number, [x: number, y: number][]> = {
    4965: [
        [3413, 9633],
        [3422, 9625],
    ],
    4966: [
        [2773, 4577],
        [2782, 4569],
    ],
    4967: [
        [2696, 4497],
        [2710, 4540],
        [2725, 4486],
        [2732, 4529],
    ],
    4968: [
        [2760, 4497],
        [2774, 4540],
        [2789, 4486],
        [2796, 4529],
    ],
    4969: [
        [2797, 4599],
        [2798, 4567],
    ],
    4970: [
        [2733, 4535],
        [2734, 4503],
    ],
};

const carrying = (...items: string[]) => {
    const slots: (number | null)[] = items.map(gameId);
    const said: string[] = [];
    const fell: number[] = [];
    const player = {
        inventory: {
            findIndex: (id: number) => slots.indexOf(id),
            set: (slot: number, { itemId }: { itemId: number }) => (slots[slot] = itemId),
            remove: (slot: number) => (slots[slot] = null),
        },
        outgoingPackets: { sendUpdateSingleWidgetItem: () => undefined },
        sendMessage: (line: string) => said.push(line),
        position: new Position(2780, 4490, 0),
        instance: { spawnWorldItem: ({ itemId }: { itemId: number }) => fell.push(itemId) },
        stopAnimation: () => undefined,
        playSound: () => undefined,
    } as unknown as Player;
    return { player, slots, said, fell };
};

describe('the ways of the mine', () => {
    it('has every ladder lead to the foot, or the top, of its other half', () => {
        const all = Object.entries(STANDS).flatMap(([id, places]) => places.map(([x, y]) => ({ id: Number(id), at: `${x},${y}` })));
        for (const [id, places] of Object.entries(STANDS)) {
            const [dx, dy] = LADDERS[Number(id)];
            for (const [x, y] of places) {
                const other = all.find(({ at }) => at === `${x + dx},${y + dy}`)!;
                const [backX, backY] = LADDERS[other.id];
                expect([dx + backX, dy + backY]).toEqual([0, 0]);
            }
        }
    });

    it('has the tunnels lead in, and out', () => {
        for (const { to, out } of Object.values(TUNNELS)) {
            expect(inTheMine(to)).toBe(!out);
        }
    });
});

describe('the glowing fungus', () => {
    const ashes = gameId('rs:ashes');

    it('turns to ashes in its own places in the pack', () => {
        const { player, slots } = carrying(GLOWING_FUNGUS, 'rs:chisel', GLOWING_FUNGUS);
        expect(turnToAshes(player)).toBe(true);
        expect(slots).toEqual([ashes, gameId('rs:chisel'), ashes]);
        expect(turnToAshes(player)).toBe(false);
    });

    it('is spoken of only by whoever had any', () => {
        const without = carrying('rs:chisel');
        takenFromTheMine(without.player);
        expect(without.said).toEqual([]);
        const bearer = carrying(GLOWING_FUNGUS);
        takenFromTheMine(bearer.player);
        expect(bearer.said).toEqual(['The strange fungus you are carrying crumbles to dust.']);
    });

    it('falls as ashes, and leaves everything else to fall as it does', () => {
        const { player, slots, said, fell } = carrying('rs:chisel', GLOWING_FUNGUS);
        expect(dropFungus(player, { itemId: gameId('rs:chisel'), amount: 1 }, 0)).toBe(false);
        expect(dropFungus(player, { itemId: gameId(GLOWING_FUNGUS), amount: 1 }, 1)).toBe(true);
        expect({ slots, said, fell }).toEqual({
            slots: [gameId('rs:chisel'), null],
            said: ['When you drop the fungus it crumbles mysteriously to dust.'],
            fell: [ashes],
        });
    });
});
