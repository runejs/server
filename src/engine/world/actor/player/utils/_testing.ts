import type { Player } from '@engine/world/actor/player/player';
import { createActorHarness } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';

/**
 * A fake player over a real `TickQueue` and `DelayManager`, for plugin tests that script the player and drive
 * ticks by hand. Every game method a plugin might call is a mock, so a test asserts what the plugin asked of
 * the player rather than what the world did with it.
 */
export function createPlayerHarness(options: { inventory?: number[] } = {}) {
    const actor = createActorHarness('player');
    const inventory = [...(options.inventory ?? [])];
    const savedMetadata: { [key: string]: unknown } = {};

    const player = Object.assign(actor.actor, {
        username: 'harness',
        displayName: 'Harness',
        position: new Position(3222, 3218, 0),
        faceDirection: 0,
        savedMetadata,
        inventory: { isFull: () => false },
        instance: { hideGameObjectTemporarily: jest.fn(), replaceGameObject: jest.fn() },
        personalInstance: { replaceGameObject: jest.fn() },
        outgoingPackets: { updateClientConfig: jest.fn() },
        skills: { getLevel: jest.fn().mockReturnValue(1), addExp: jest.fn() },
        playAnimation: jest.fn(),
        stopAnimation: jest.fn(),
        playSound: jest.fn(),
        sendMessage: jest.fn(),
        face: jest.fn(),
        teleport: jest.fn(),
        giveItem: jest.fn((item: number | { itemId: number }) => {
            inventory.push(typeof item === 'number' ? item : item.itemId);
            return true;
        }),
        removeFirstItem: jest.fn((itemId: number) => {
            const index = inventory.indexOf(itemId);
            if (index === -1) {
                return -1;
            }
            inventory.splice(index, 1);
            return index;
        }),
        hasItemInInventory: jest.fn((itemId: number) => inventory.includes(itemId)),
    }) as unknown as Player;

    /**
     * What the player carries now, as item ids in the order they were given.
     */
    const carried = (): number[] => [...inventory];

    /**
     * A step the player takes on their own initiative, which is what interrupts a weak script.
     */
    const walkAway = (): void => actor.interrupted.next('movement');

    return { ...actor, player, carried, walkAway };
}
