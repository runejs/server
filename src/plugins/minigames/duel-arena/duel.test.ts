import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Subject } from 'rxjs';
import { accept, challenge, duelInRing } from './duel';

/** The hour a duel may last (row DA-5), by a clock wound on by hand. What is staked is stakes.test's, and the duel played is the scenes'. */
const mockClock = { now: 0, waiting: [] as { until: number; go: () => void }[] };
const mockDying = new Set<unknown>();
const mockBack: unknown[] = [];

jest.mock('@engine/world/task', () => ({
    schedule: (ticks: number) => new Promise<void>(go => mockClock.waiting.push({ until: mockClock.now + ticks, go })),
}));
jest.mock('@engine/world', () => ({ activeWorld: { playerList: [] } }));
jest.mock('@engine/config/config-handler', () => ({ widgets: { inventory: {} }, findItem: () => null }));
jest.mock('@engine/world/actor/dialogue', () => ({}));
jest.mock('@engine/world/actor/player/player', () => ({ FULL_RUN_ENERGY: 10000 }));
jest.mock('@plugins/combat/core/combat-state', () => ({ isDying: (player: unknown) => mockDying.has(player) }));
jest.mock('@plugins/combat/core/death', () => ({ revive: () => undefined }));
jest.mock('@plugins/combat/core/departure', () => ({ loseBlowsOnTheWay: () => undefined }));
jest.mock('@plugins/combat/core/effects', () => ({ restoreStats: () => undefined }));
jest.mock('@plugins/combat/core/poison', () => ({ curePoison: () => undefined }));
jest.mock('@plugins/combat/core/pvp', () => ({ FIGHT_OPTION: 'Fight' }));
jest.mock('@plugins/combat/core/specials', () => ({ setSpecialArmed: () => undefined, setSpecialEnergy: () => undefined }));
jest.mock('@plugins/combat/core/squares', () => {
    let tiles = 0;
    return {
        isFree: () => true,
        freeTileIn: (_player: unknown, area: { x: number; y: number }) => new Position(area.x + (tiles++ % 9), area.y, 0),
    };
});
jest.mock('@plugins/combat/prayer/prayers', () => ({ deactivateAllPrayers: () => undefined }));
jest.mock('@plugins/player/trade/trade', () => ({ online: () => true, stacks: () => true }));
jest.mock('./scoreboard', () => ({ putOnBoard: () => undefined }));
jest.mock('./screens', () => ({
    ...jest.requireActual('./screens'),
    openConfirm: () => undefined,
    openRules: () => undefined,
    openVictory: () => undefined,
    showStakes: () => undefined,
}));
jest.mock('./stakes', () => ({
    lacksRoom: () => null,
    layDown: () => undefined,
    undress: () => undefined,
    settle: () => undefined,
    spoilsOf: () => [],
    claimSpoils: () => undefined,
    takeBackOwn: (player: unknown) => mockBack.push(player),
}));

/** Lets the ticks go by, whatever waits for one of them going on in it. */
const wind = async (ticks: number): Promise<void> => {
    const end = mockClock.now + ticks;
    while (true) {
        for (let turn = 0; turn < 10; turn++) {
            await Promise.resolve();
        }
        const next = mockClock.waiting.filter(({ until }) => until <= end).sort((a, b) => a.until - b.until)[0];
        if (!next) {
            mockClock.now = end;
            return;
        }
        mockClock.waiting.splice(mockClock.waiting.indexOf(next), 1);
        mockClock.now = next.until;
        next.go();
    }
};

const duellist = (username: string): { player: Player; told: string[] } => {
    const told: string[] = [];
    const player = {
        username,
        displayName: username,
        position: new Position(3365, 3275, 0),
        inventory: { items: [] },
        equipment: { items: [] },
        interfaceState: { closed: new Subject(), hasModalOpen: () => false, closeAllSlots: () => undefined },
        lock: { has: () => false, hold: () => ({ release: () => undefined }) },
        interaction: { cancel: () => undefined },
        walkingQueue: { clear: () => undefined },
        music: { jingle: () => undefined },
        outgoingPackets: new Proxy({}, { get: () => () => undefined }),
        onLogout: () => () => undefined,
        sendMessage: (line: string) => told.push(line),
        teleport: (to: Position) => (player.position = to),
        overhead: () => undefined,
        freeze: () => undefined,
        showPlayerOption: () => undefined,
        setRunEnergy: () => undefined,
        stopAnimation: () => undefined,
        save: () => undefined,
    } as unknown as Player;
    return { player, told };
};

const HOUR = 6000;
const COUNTDOWN = 5;
const DRAW = 'Your duel ended in an honourable draw.';

const inTheRing = async () => {
    const [one, two] = [duellist('one'), duellist('two')];
    challenge(one.player, two.player);
    challenge(two.player, one.player);
    for (const stage of ['rules', 'confirm'] as const) {
        accept(one.player, stage);
        accept(two.player, stage);
    }
    expect(duelInRing(one.player)?.stage).toBe('countdown');
    await wind(COUNTDOWN);
    expect(duelInRing(one.player)?.stage).toBe('fight');
    return [one, two];
};

describe('a duel that will not end', () => {
    beforeEach(() => {
        mockClock.waiting.length = 0;
        mockBack.length = 0;
        mockDying.clear();
    });

    it('is a draw after an hour, and not before: each has their own back', async () => {
        const [one, two] = await inTheRing();
        await wind(HOUR - 1);
        expect(duelInRing(one.player)).toBeDefined();
        expect(mockBack).toEqual([]);

        await wind(1);
        expect([duelInRing(one.player), duelInRing(two.player)]).toEqual([undefined, undefined]);
        expect(mockBack).toEqual([one.player, two.player]);
        expect(one.told).toContain(DRAW);
        expect(two.told).toContain(DRAW);
    });

    it('waits for one who is dying as the hour strikes: they have lost', async () => {
        const [one, two] = await inTheRing();
        await wind(HOUR - 3);
        mockDying.add(two.player);
        await wind(10);
        expect(duelInRing(one.player)?.stage).toBe('fight');
        expect(one.told).not.toContain(DRAW);
        expect(mockBack).toEqual([]);
    });
});

describe('the last accept', () => {
    beforeEach(() => mockDying.clear());

    const nearlyAccepted = () => {
        const [one, two] = [duellist('one'), duellist('two')];
        challenge(one.player, two.player);
        challenge(two.player, one.player);
        accept(one.player, 'rules');
        accept(two.player, 'rules');
        accept(one.player, 'confirm');
        return [one, two];
    };

    it('takes both to the ring', () => {
        const [one, two] = nearlyAccepted();
        accept(two.player, 'confirm');
        expect(duelInRing(one.player)?.stage).toBe('countdown');
    });

    it.each([0, 1])('takes nobody there where one of them is dying (%d)', who => {
        const both = nearlyAccepted();
        mockDying.add(both[who].player);
        accept(both[1].player, 'confirm');
        expect(both.map(({ player }) => duelInRing(player))).toEqual([undefined, undefined]);
    });

    it.each([0, 1])('takes nobody there who has teleported away with the screen open (%d)', who => {
        const both = nearlyAccepted();
        both[who].player.position = new Position(3222, 3218, 0);
        accept(both[1].player, 'confirm');
        expect(both[who].player.position).toEqual(new Position(3222, 3218, 0));
        expect(both.map(({ player }) => duelInRing(player))).toEqual([undefined, undefined]);
    });
});
