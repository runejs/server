import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { LandscapeObject } from '@runejs/filestore';
import { RINGS, type RingKind, across, around, nearestOf, objectsOf, ringIn } from './rings';
import { rooms } from './rooms';

const item = (key: string, slot: string): ItemDetails =>
    ({ key, gameId: gameId(key), equipmentData: { equipmentSlot: slot } }) as ItemDetails;
const gloves = item('rs:boxing_gloves:7673', 'main_hand');
const sword = item('rs:wooden_sword', 'main_hand');
const shield = item('rs:wooden_shield:7676', 'off_hand');
const helm = item('rs:bronze_full_helm', 'head');

describe('what a ring allows', () => {
    it.each([
        ['boxing_ring', [true, false, false, false]],
        ['fencing_ring', [true, true, false, false]],
        ['combat_ring', [true, true, true, true]],
        ['ranging_pedestals', [true, true, true, true]],
        ['balance_beam', [false, false, false, true]],
    ] as [RingKind, boolean[]][])('%s: gloves, a sword, a shield, a helmet', (kind, allowed) => {
        expect([gloves, sword, shield, helm].map(RINGS[kind].wears)).toEqual(allowed);
    });
});

describe('where one fights', () => {
    /** The floor of the room as the cache's map has it, four tiles each way, from the south-west. */
    const FLOORS = [
        [15294, 15293, 15293, 15295],
        [15291, 15292, 15292, 15291],
        [15291, 15292, 15292, 15291],
        [15290, 15288, 15288, 15289],
    ];
    const floor = FLOORS.flatMap((row, y) =>
        row.map((objectId, x) => ({ objectId, x: 2 + x, y: 2 + y, level: 0, type: 22, orientation: 0 })),
    );
    const ringOf = (ring: string) =>
        ringIn({ hotspotsIn: () => floor } as never, { kind: 'combat_room', x: 0, y: 0, level: 0, turn: 0, pieces: { ring } })!;

    it('is the whole square, two tiles across from each other, or four in a row', () => {
        expect(rooms.get('combat_room')!.spots.some(({ key }) => key === 'ring')).toBe(true);
        for (const kind of ['boxing_ring', 'fencing_ring', 'combat_ring']) {
            expect(ringOf(kind).tiles).toHaveLength(16);
        }
        expect(ringOf('ranging_pedestals').tiles).toEqual([
            { x: 2, y: 5 },
            { x: 5, y: 2 },
        ]);
        expect(ringOf('balance_beam').tiles).toEqual([2, 3, 4, 5].map(x => ({ x, y: 5 })));
        expect(around(ringOf('combat_ring').tiles, 0)).toEqual({ x: 2, y: 2, w: 4, h: 4, level: 0 });
        expect(nearestOf(ringOf('combat_ring').tiles, { x: 1, y: 1 })).toEqual({ x: 2, y: 2 });
    });

    it('is across the edge a wall stands on', () => {
        const wall = (orientation: number) => ({ x: 1, y: 1, orientation }) as LandscapeObject;
        expect([0, 1, 2, 3].map(turn => across(wall(turn)))).toEqual([
            { x: 0, y: 1 },
            { x: 1, y: 2 },
            { x: 2, y: 1 },
            { x: 1, y: 0 },
        ]);
        expect(objectsOf('ranging_pedestals').sort()).toEqual([13145, 13147]);
    });
});
