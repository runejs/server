import type { Npc } from '@engine/world/actor/npc';
import { createActorHarness } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';

/**
 * An NPC over a real tick queue, with the actions a background character takes as mocks.
 */
export function createCharacter(key: string, at: { x: number; y: number } = { x: 3200, y: 3200 }) {
    const harness = createActorHarness('npc');
    let exists = true;
    Object.defineProperty(harness.actor, 'exists', { get: () => exists });
    const interaction = { active: false, cancel: jest.fn() };
    const npc = Object.assign(harness.actor, {
        key,
        faceDirection: 1,
        position: new Position(at.x, at.y, 0),
        initialPosition: new Position(at.x, at.y, 0),
        interaction,
        say: jest.fn(),
        playAnimation: jest.fn(),
        stopAnimation: jest.fn(),
        face: jest.fn(),
        clearFaceActor: jest.fn(),
        walkTo: jest.fn((target: Position) => {
            npc.position = target;
            return true;
        }),
        haltRandomMovement: jest.fn(),
        // Already beside whoever it walks to: the arrival runs at once
        interact: jest.fn((request: { run: () => void }) => request.run()),
    }) as unknown as Npc & { position: Position };

    const lines = (): string[] => (npc.say as jest.Mock).mock.calls.map(call => String(call[0]));
    const animations = (): number[] => (npc.playAnimation as jest.Mock).mock.calls.map(call => Number(call[0]));

    return { ...harness, npc, lines, animations, despawn: () => (exists = false) };
}
