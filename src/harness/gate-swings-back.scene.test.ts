import { DOOR_RESET_TICKS } from '@plugins/objects/doors/door.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A fence gate opened shuts itself 500 ticks later, both leaves, as Lost City 377's open_gate has it: the open leaves
 * are added, and the shut ones deleted, for 500 ticks (gates.rs2; 2004scape the same). The gate east of Lumbridge at
 * 3236,3285 (1551 and its other leaf 1553).
 */
const GATE = { id: 1551, x: 3236, y: 3285 };
const OPEN_LEAVES = [1552, 1556];
const SHUT_LEAVES = [1551, 1553];

describe('a fence gate left open', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen = async (): Promise<number[]> =>
        (await player.look(6)).entities
            .filter(e => e.type === 'object')
            .map(e => e.id ?? -1)
            .filter(id => [...OPEN_LEAVES, ...SHUT_LEAVES].includes(id))
            .sort();
    let afterOpening: number[] = [];
    let justBefore: number[] = [];
    let after: number[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 67 });
        scene.placePlayer({ at: { x: GATE.x + 2, y: GATE.y } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const gate = (await player.look(6)).entities.find(
            e => e.type === 'object' && e.id === GATE.id && e.at.x === GATE.x && e.at.y === GATE.y,
        );
        if (!gate) {
            throw new Error(`No gate ${GATE.id} at ${GATE.x},${GATE.y} in view.`);
        }
        await player.click(gate.ref, 'Open');
        await time.advance(4);
        afterOpening = await seen();
        // Walk away, so no one is by it
        await player.walkTo(GATE.x + 4, GATE.y);
        await time.advance(DOOR_RESET_TICKS - 12);
        justBefore = await seen();
        await time.advance(12);
        after = await seen();
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens both leaves', () => {
        expect(afterOpening).toEqual(OPEN_LEAVES);
    });

    it('stands open until its 500 ticks are up', () => {
        expect(justBefore).toEqual(OPEN_LEAVES);
    });

    it('then shuts both leaves by itself', () => {
        expect(after).toEqual(SHUT_LEAVES);
    });
});
