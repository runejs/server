import type { Actor, ActorType } from '@engine/world/actor/actor';
import type { InteractionRequest } from '@engine/world/actor/interaction';
import { PlayerLock } from '@engine/world/actor/player/lock';
import { Skills } from '@engine/world/actor/skills';
import { UpdateFlags } from '@engine/world/actor/update-flags';
import { createActorHarness, flushPromises, playTick } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';

/**
 * An actor for the combat library: a real tick queue, delay manager, skills and update flags over the mock
 * that `createActorHarness` builds, with the rest of what the library touches as spies. The interaction slot
 * is a stub that keeps the last request so a test can drive its handler by hand.
 */
export function createCombatActor(type: ActorType = 'player', key = 'rs:goblin') {
    const harness = createActorHarness(type);
    const interaction = {
        active: false,
        request: null as InteractionRequest | null,
        cancel: jest.fn(),
        start: jest.fn(),
        movedSince: jest.fn(() => false),
    };
    interaction.cancel.mockImplementation(() => {
        interaction.active = false;
    });

    const actor = Object.assign(harness.actor, {
        key,
        position: new Position(3200, 3200, 0),
        updateFlags: new UpdateFlags(),
        metadata: {},
        actionPipeline: { call: jest.fn(async () => undefined) },
        interaction,
        interact: jest.fn((request: InteractionRequest) => {
            interaction.active = true;
            interaction.request = request;
        }),
        playAnimation: jest.fn(),
        playSound: jest.fn(),
        kill: jest.fn(),
        sendMessage: jest.fn(),
        teleport: jest.fn(),
        haltRandomMovement: jest.fn(),
        initiateRandomMovement: jest.fn(),
        resumeWandering: jest.fn(),
        movementRadius: 0,
        exists: true,
        lock: new PlayerLock(),
        settings: { autoRetaliateEnabled: true, attackStyle: 0 },
        savedMetadata: {},
        outgoingPackets: { updateSkill: jest.fn(), updateClientConfig: jest.fn() },
        getEquippedItem: () => null,
        bonuses: {
            offensive: { speed: 0, stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 },
            defensive: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 },
            skill: { strength: 0, prayer: 0 },
        },
    }) as unknown as Actor & {
        interaction: typeof interaction;
        interact: jest.Mock;
        playAnimation: jest.Mock;
        playSound: jest.Mock;
        kill: jest.Mock;
        sendMessage: jest.Mock;
        teleport: jest.Mock;
        haltRandomMovement: jest.Mock;
        initiateRandomMovement: jest.Mock;
        resumeWandering: jest.Mock;
    };
    Object.assign(actor, { skills: new Skills(actor) });

    /**
     * One tick, played on the turn clock (`playTick`): delays, then the queue, then the interaction handler if
     * there is one.
     */
    const advance = async (ticks = 1): Promise<void> => {
        for (let i = 0; i < ticks; i++) {
            await playTick(async () => {
                harness.tick();
                await flushPromises();
                const outcome = interaction.active ? interaction.request?.run() : undefined;
                if (outcome instanceof Promise) {
                    await outcome;
                } else if (outcome === false) {
                    interaction.active = false;
                }
            });
        }
    };

    return { ...harness, actor, interaction, advance };
}
