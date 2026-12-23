import { MinimapState } from '@engine/net/outbound-packet-handler';
import { PlayerLock } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { playCutscene, playCutscenes } from './runner';
import { Cutscene } from './schema';

/** The world's clock, moved by the tests: each `ticks` waits for the next `tick()`. */
const mockWaiting: (() => void)[] = [];
jest.mock('@engine/world', () => ({
    activeWorld: { ticks: () => new Promise<void>(resolve => mockWaiting.push(resolve)) },
}));

const tick = async (count = 1): Promise<void> => {
    for (let i = 0; i < count; i++) {
        mockWaiting.splice(0).forEach(resolve => resolve());
        // All that follows from the tick runs before the next
        await new Promise(resolve => setImmediate(resolve));
    }
};

const AT = { x: 3200, y: 3200, level: 0 };

const threeTicks = (id: string): Cutscene =>
    Cutscene.parse({
        id,
        stage: 'shared',
        player: { at: AT },
        fade: false,
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, sound: { id: 1 } },
        ],
        length: 3,
        end: 'stay',
    });

const watcher = () => {
    const setMinimapState = jest.fn();
    const playSound = jest.fn();
    const player = {
        username: 'watcher',
        lock: new PlayerLock(),
        position: new Position(AT.x, AT.y, AT.level),
        arena: null,
        personalInstance: {},
        interaction: { cancel: jest.fn() },
        walkingQueue: { clear: jest.fn(), speed: null },
        interfaceState: { closeAllSlots: jest.fn(), chatboxWidget: null },
        outgoingPackets: { setMinimapState },
        camera: { reset: jest.fn() },
        playSound,
        jumpTo: jest.fn(),
        stopAnimation: jest.fn(),
        clearFaceActor: jest.fn(),
    };
    return { player: player as unknown as Player, setMinimapState, playSound };
};

describe('playing cutscenes', () => {
    beforeEach(() => mockWaiting.splice(0));

    it('refuses a second one while the first plays, which goes on to its end', async () => {
        const { player, playSound } = watcher();
        const first = playCutscene(player, threeTicks('first'));
        await tick();
        await expect(playCutscene(player, threeTicks('second'))).rejects.toThrow('watcher is already watching a cutscene.');
        await expect(playCutscenes(player, [{ cutscene: threeTicks('third') }])).rejects.toThrow('already watching');
        await tick(4);
        await expect(first).resolves.toBe('finished');
        expect(playSound).toHaveBeenCalledTimes(1);
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('plays a row to its end, its parts not refusing one another, the minimap black throughout', async () => {
        const { player, playSound, setMinimapState } = watcher();
        const row = playCutscenes(player, [{ cutscene: threeTicks('first') }, { cutscene: threeTicks('second') }]);
        await tick(4);
        expect(player.lock.has('cutscene')).toBe(true);
        await expect(playCutscene(player, threeTicks('another'))).rejects.toThrow('already watching');
        await tick(4);
        await expect(row).resolves.toBe('finished');
        expect(playSound).toHaveBeenCalledTimes(2);
        expect(setMinimapState.mock.calls).toEqual([[MinimapState.BLACK], [MinimapState.BLACK], [MinimapState.NORMAL]]);
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('lets another start once the first is over', async () => {
        const { player } = watcher();
        const first = playCutscene(player, threeTicks('first'));
        await tick(4);
        await first;
        const second = playCutscene(player, threeTicks('second'));
        await tick(4);
        await expect(second).resolves.toBe('finished');
    });
});
