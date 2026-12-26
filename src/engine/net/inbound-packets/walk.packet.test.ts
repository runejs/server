// First, for the engine's modules to load in their own order
import '@engine/world';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import { DelayManager } from '@engine/world/actor/delay-manager';
import { Player } from '@engine/world/actor/player/player';
import { TickQueue, turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, playTick } from '@engine/world/actor/utils/_testing';
import walkPackets from './walk.packet';

const LINE = "You're frozen and can't move!";
const [GROUND, MINIMAP, WITH_A_CLICK_ON_A_THING] = [73, 236, 89];

/** A player with the engine's own clock, delays and freeze. */
const createWalker = () => {
    const sendMessage = jest.fn();
    const walkTrigger = jest.fn();
    const add = jest.fn();
    const { interrupted$ } = createMockActor('player').actor;
    const player = Object.assign(Object.create(Player.prototype), {
        interrupted$,
        active: true,
        interaction: { hold: jest.fn() },
        interfaceState: { widgetSlots: {} },
        walkingQueue: { clear: jest.fn(), add, valid: false, runsThisWalk: false },
        _runEnergy: 10000,
        interrupt: jest.fn(),
        sendMessage,
        walkTrigger,
    }) as Player;
    Object.assign(player, { tickQueue: new TickQueue(player), delayManager: new DelayManager(player) });
    /** A world tick, with something done in the player's turn. */
    const tick = (inTurn: () => void = () => undefined): Promise<void> =>
        playTick(() => {
            player.delayManager.tick();
            player.tickQueue.tick();
            inTurn();
        });
    /** Clicks between ticks, and says whether the walk was taken. */
    const click = (opcode = GROUND, ctrl = false): boolean => {
        add.mockClear();
        const buffer = { get: (type: string) => (type === 'byte' && ctrl ? 1 : 0) };
        const packet = { packetId: opcode, packetSize: opcode === MINIMAP ? 19 : 5, buffer } as unknown as PacketData;
        walkPackets.find(each => each.opcode === opcode)!.handler(player, packet);
        return add.mock.calls.length > 0;
    };
    return { player, sendMessage, walkTrigger, tick, click };
};

describe('a walk asked for while held', () => {
    let walker: ReturnType<typeof createWalker>;

    beforeEach(() => {
        turnClock.inProgress = false;
        walker = createWalker();
    });

    const held = async (hold: () => void, ticks: number): Promise<boolean[]> => {
        await walker.tick(hold);
        const taken: boolean[] = [];
        for (let after = 1; after <= ticks; after++) {
            // Played in the tick this many after the hold
            taken.push(walker.click());
            await walker.tick();
        }
        return taken;
    };

    it('is refused by a freeze until the tick it ends in, and taken in that one', async () => {
        expect(await held(() => walker.player.freeze(3, LINE), 4)).toEqual([false, false, true, true]);
        expect(walker.sendMessage.mock.calls).toEqual([[LINE], [LINE]]);
    });

    it('is refused by a stun until the tick it ends in, and taken in that one', async () => {
        expect(await held(() => void walker.player.delayManager.applyStun(3), 4)).toEqual([false, false, true, true]);
        // Content's to say, as often as it is asked to
        expect(walker.walkTrigger).toHaveBeenCalledTimes(2);
        expect(walker.sendMessage).not.toHaveBeenCalled();
    });

    it("is refused by a script's delay in the tick it ends in too: the game takes input before it lifts one", async () => {
        expect(await held(() => void walker.player.delayManager.applyDelay(3), 4)).toEqual([false, false, false, true]);
    });

    it("is refused only as long as each lasts when a script's delay begins during a stun", async () => {
        const { delayManager } = walker.player;
        // The delay ends first: the stun's last tick takes the click
        const shorter = () => {
            void delayManager.applyStun(4);
            void delayManager.applyDelay(2);
        };
        expect(await held(shorter, 5)).toEqual([false, false, false, true, true]);
        // They end together: the delay refuses that tick's
        const together = () => {
            void delayManager.applyStun(3);
            void delayManager.applyDelay(3);
        };
        expect(await held(together, 5)).toEqual([false, false, false, true, true]);
    });

    it('says why once on the minimap too, and leaves the word to the interaction with a click on a thing', async () => {
        await walker.tick(() => walker.player.freeze(3, LINE));
        expect(walker.click(MINIMAP)).toBe(false);
        expect(walker.sendMessage.mock.calls).toEqual([[LINE]]);
        expect(walker.click(WITH_A_CLICK_ON_A_THING)).toBe(false);
        expect(walker.sendMessage).toHaveBeenCalledTimes(1);
    });
});

describe('Ctrl held with a click (Jagex, 2 November 2006; Lost City 377, MoveClickHandler)', () => {
    let walker: ReturnType<typeof createWalker>;
    const runs = () => walker.player.walkingQueue.runsThisWalk;

    beforeEach(() => {
        turnClock.inProgress = false;
        walker = createWalker();
    });

    it.each([
        ['the ground', GROUND],
        ['the minimap', MINIMAP],
        ['a thing or a person', WITH_A_CLICK_ON_A_THING],
    ])('runs that walk, on %s, and the next click without it does not', (_, opcode) => {
        expect(walker.click(opcode, true)).toBe(true);
        expect(runs()).toBe(true);
        walker.click(opcode);
        expect(runs()).toBe(false);
    });

    it.each([
        [100, true],
        [99, false],
    ])('takes one percent of the energy: with %i hundredths, %s', (energy, does) => {
        Object.assign(walker.player, { _runEnergy: energy });
        walker.click(GROUND, true);
        expect(runs()).toBe(does);
    });

    it('is lost with a click refused by a hold', async () => {
        await walker.tick(() => walker.player.freeze(3, LINE));
        expect(walker.click(GROUND, true)).toBe(false);
        expect(runs()).toBe(false);
    });
});
