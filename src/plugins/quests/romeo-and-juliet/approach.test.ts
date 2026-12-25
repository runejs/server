import { PlayerQuest } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { inTalk, looksForSomebody } from './approach';

const mockWorld = { currentTick: 1000, players: [] as unknown[], findNearbyPlayers: (): unknown[] => mockWorld.players };

jest.mock('@engine/world', () => ({
    get activeWorld() {
        return mockWorld;
    },
}));
// He goes up to whoever he can
jest.mock('@engine/util/rng', () => ({ random: () => 0 }));
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: () => true }));
jest.mock('@plugins/combat/core/combat-state', () => ({ inCombat: () => false, isDying: () => false }));
jest.mock('@engine/world/actor/player/cutscene/runner', () => ({ isPerforming: () => false }));
jest.mock('./romeo', () => ({ talkToRomeo: jest.fn() }));

const position = { x: 3211, y: 3422, level: 0, key: '3211,3422' };

/** Somebody standing about beside him who has not begun the quest. */
const stranger = (): Player =>
    ({
        position,
        inWorld: true,
        getQuest: (id: string) => new PlayerQuest(id),
        walkingQueue: { moving: () => false },
        interaction: { active: false },
        delayManager: { isDelayed: () => false },
        lock: { locked: false },
        interfaceState: { hasAnyOpen: () => false, chatboxWidget: null },
        sendMessage: jest.fn(),
    }) as unknown as Player;

/** Romeo, who looks about him so many times, and the number of times he goes up to somebody. */
const romeoLooking = async (times: number): Promise<number> => {
    let looks = 0;
    const interact = jest.fn(({ run }: { run: () => void }) => run());
    const romeo = {
        exists: true,
        position,
        instance: { instanceId: null },
        interaction: { active: false },
        haltRandomMovement: jest.fn(),
        resumeWandering: jest.fn(),
        interact,
        tickQueue: {
            requestTicks: async ({ ticks }: { ticks: number }) => {
                if (++looks > times) {
                    throw new Error('He has left the world');
                }
                mockWorld.currentTick += ticks;
            },
        },
    } as unknown as Npc;
    await looksForSomebody({ npc: romeo });
    return interact.mock.calls.length;
};

describe('Romeo going up to somebody', () => {
    it('goes up to a stranger once, and lets them be while they are about', async () => {
        const player = stranger();
        mockWorld.players = [player];
        expect(await romeoLooking(20)).toBe(1);
        expect(player.sendMessage).toHaveBeenCalledWith('Romeo approaches you...');
    });

    it('lets be one who has just talked to him of their own accord', async () => {
        const player = stranger();
        mockWorld.players = [player];
        await inTalk(async () => undefined)({ npc: {} as Npc, player });
        expect(await romeoLooking(20)).toBe(0);
        expect(player.sendMessage).not.toHaveBeenCalled();
    });

    it('goes up to them again once they have been away for five minutes', async () => {
        const player = stranger();
        mockWorld.players = [player];
        await inTalk(async () => undefined)({ npc: {} as Npc, player });
        mockWorld.currentTick += 501;
        expect(await romeoLooking(1)).toBe(1);
    });
});
