import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { goesRound } from './petes-round';

const mockLiftsLid = jest.fn(() => false);

jest.mock('@engine/world', () => ({ activeWorld: { findNearbyPlayers: () => [] } }));
jest.mock('./chest', () => ({ liftsLid: () => mockLiftsLid(), partyChest: jest.fn(), dropFromChest: jest.fn() }));

const BEFORE_CHEST = new Position(2730, 3470, 0);

describe("Party Pete's round", () => {
    /** Four tiles off the chest, a tile a tick; somebody stands in his way for so many ticks, which ends every walk of his. */
    const walker = (heldUpFor: number) => {
        let tick = 0;
        let isWalking = false;
        const pete = {
            position: new Position(BEFORE_CHEST.x + 4, BEFORE_CHEST.y, 0),
            instance: { instanceId: null },
            pathfinding: { walkTo: jest.fn(() => (isWalking = true)) },
            walkingQueue: { moving: () => isWalking },
            tickQueue: {
                requestTicks: ({ ticks }: { ticks: number }): Promise<void> => {
                    for (let passed = 0; passed < ticks; passed++) {
                        isWalking &&= tick++ >= heldUpFor && !pete.position.equals(BEFORE_CHEST);
                        if (isWalking) {
                            pete.position = new Position(pete.position.x - 1, pete.position.y, 0);
                        }
                    }
                    return Promise.resolve();
                },
            },
            haltRandomMovement: jest.fn(),
            resumeWandering: jest.fn(),
            face: jest.fn(),
            playAnimation: jest.fn(),
            say: jest.fn(),
        };
        return pete;
    };
    const goes = async (heldUpFor: number) => {
        const pete = walker(heldUpFor);
        await goesRound(pete as unknown as Npc);
        return pete;
    };

    beforeEach(() => mockLiftsLid.mockClear());

    it('sets off again when somebody has stood in his way, and opens the chest from before it', async () => {
        const pete = await goes(5);
        expect(pete.pathfinding.walkTo.mock.calls.length).toBeGreaterThan(1);
        expect(pete.position.equals(BEFORE_CHEST)).toBe(true);
        expect(mockLiftsLid).toHaveBeenCalledTimes(1);
        expect(pete.say).toHaveBeenCalledWith("Right, let's have a look.");
        expect(pete.resumeWandering).toHaveBeenCalledTimes(1);
    });

    it('sets off once with nobody in his way', async () => {
        expect((await goes(0)).pathfinding.walkTo).toHaveBeenCalledTimes(1);
    });

    it('opens nothing from afar when he is kept from it, and strolls on', async () => {
        const pete = await goes(1_000);
        expect(mockLiftsLid).not.toHaveBeenCalled();
        expect(pete.say).not.toHaveBeenCalled();
        expect(pete.playAnimation).not.toHaveBeenCalled();
        expect(pete.resumeWandering).toHaveBeenCalledTimes(1);
    });
});
