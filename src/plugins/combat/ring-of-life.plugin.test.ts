import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { equipmentIndex } from '@engine/config/item-config';
import { PlayerLock } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf } from './core/combat-state';
import { depart } from './core/departure';
import ringOfLife from './ring-of-life.plugin';

const RING = 2570;
const LUMBRIDGE = new Position(3222, 3218, 0);
const VARROCK = new Position(3213, 3424, 0);
const world: { player: unknown; waited: number; onTick?: () => void } = { player: null, waited: 0 };

jest.mock('@engine/config/item-keys', () => ({ gameId: () => 2570 }));
jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: () => world.player } }));
jest.mock('@engine/world/task', () => ({
    schedule: async (ticks: number) => {
        world.waited += ticks;
        world.onTick?.();
    },
}));
jest.mock('./core/squares', () => ({ freeTileAround: () => null }));
jest.mock('@plugins/items/teleports/crossing', () => ({
    landByTeleport: (player: Player, to: Position) => {
        player.position = to;
        return true;
    },
}));

const wearerAt = (position: Position, hitpoints: number, { most = 99, ring = RING, teleblock = 0 } = {}) => {
    const said: string[] = [];
    const RING_FINGER = equipmentIndex('ring');
    const items: ({ itemId: number } | null)[] = [];
    items[RING_FINGER] = { itemId: ring };
    const pack: number[] = [];
    const player = {
        type: 'player',
        username: 'wearer',
        position,
        skills: { hitpoints: { level: hitpoints, levelForExp: most } },
        metadata: {},
        onLeave: jest.fn(),
        savedMetadata: teleblock ? { teleblock } : {},
        lock: new PlayerLock(),
        tickQueue: { currentTick: 100 },
        equipment: { items, remove: (slot: number) => (items[slot] = null) },
        getEquippedItem: () => items[RING_FINGER],
        removeFirstItem: () => {
            pack.pop();
        },
        equipmentChanged: jest.fn(),
        interfaceState: { closeAllSlots: jest.fn() },
        interrupt: jest.fn(),
        interaction: { cancel: jest.fn() },
        walkingQueue: { clear: jest.fn() },
        delayManager: { scriptDelay: jest.fn(() => Promise.resolve()) },
        playSound: jest.fn(),
        playAnimation: jest.fn(),
        playGraphics: jest.fn(),
        sendMessage: (line: string) => said.push(line),
    } as unknown as Player;
    world.player = player;
    const struck = async (kind: 'hit' | 'miss' | 'poison' = 'hit') => {
        const hook = ringOfLife.hooks[0] as unknown as { handler: (action: CombatHitAction) => void };
        hook.handler({ hit: { damage: 1, kind }, source: null, target: player });
        for (let i = 0; i < 20; i++) {
            await Promise.resolve();
        }
    };
    const saved = () => player.position.equals(LUMBRIDGE);
    const takesOff = (): void => {
        items[RING_FINGER] = null;
        pack.push(ring);
    };
    return { player, said, struck, saved, pack, takesOff, worn: () => items[RING_FINGER] !== null };
};

beforeEach(() => {
    world.waited = 0;
    world.onTick = undefined;
});

describe('the ring of life', () => {
    it.each([
        ['a tenth, rounded down', 9, 99, true],
        ['one above it', 10, 99, false],
        ['the 19 of 99 recorded', 19, 99, false],
        ['one of ten', 1, 10, true],
        ['two of ten', 2, 10, false],
        ['nothing left: the blow killed', 0, 99, false],
    ])('at %s', async (_, left, most, saves) => {
        const wearer = wearerAt(VARROCK, left, { most });
        await wearer.struck();
        expect([wearer.saved(), wearer.worn()]).toEqual([saves, !saves]);
    });

    it('lands three ticks after the hit, and says so once', async () => {
        const wearer = wearerAt(VARROCK, 9);
        await wearer.struck();
        await wearer.struck();
        expect(world.waited).toBe(3);
        expect(wearer.said).toEqual(['Your Ring of Life saves you and is destroyed in the process.']);
        expect(wearer.player.playAnimation).toHaveBeenNthCalledWith(1, 714);
    });

    it('is gone too for one who takes it off on the way', async () => {
        const wearer = wearerAt(VARROCK, 9);
        world.onTick = wearer.takesOff;
        await wearer.struck();
        expect([wearer.saved(), wearer.worn(), wearer.pack]).toEqual([true, false, []]);
    });

    it('is asked by a hit of nothing too, and not by poison', async () => {
        const missed = wearerAt(VARROCK, 9);
        await missed.struck('miss');
        expect(missed.saved()).toBe(true);
        const poisoned = wearerAt(VARROCK, 9);
        await poisoned.struck('poison');
        expect([poisoned.saved(), poisoned.worn()]).toEqual([false, true]);
    });

    it('does nothing for another ring', async () => {
        const wearer = wearerAt(VARROCK, 9, { ring: 2550 });
        await wearer.struck();
        expect(wearer.saved()).toBe(false);
    });

    it.each([
        ['level 30 of the Wilderness', new Position(3100, 3520 + 30 * 8 - 1, 0), true],
        ['level 31', new Position(3100, 3520 + 30 * 8, 0), false],
        ['a ring of the Duel Arena', new Position(3340, 3250, 0), false],
        ['a ring of it with obstacles', new Position(3340, 3230, 0), false],
        ['beside the rings', new Position(3360, 3215, 0), true],
    ])('in %s', async (_, position, saves) => {
        const wearer = wearerAt(position, 9);
        await wearer.struck();
        expect([wearer.saved(), wearer.worn()]).toEqual([saves, !saves]);
    });

    it('does not work through a Tele Block', async () => {
        const wearer = wearerAt(new Position(3100, 3530, 0), 9, { teleblock: 100 });
        await wearer.struck();
        expect([wearer.saved(), wearer.worn(), wearer.said]).toEqual([false, true, []]);
    });

    it('leaves a player an encounter holds, told why', async () => {
        const wearer = wearerAt(VARROCK, 9);
        wearer.player.lock.hold('encounter', { bounds: { x: 3200, y: 3400, w: 40, h: 40, level: 0 }, message: 'Not yet.' });
        await wearer.struck();
        expect([wearer.saved(), wearer.worn(), wearer.said]).toEqual([false, true, ['Not yet.']]);
    });

    it('waits for an obstacle or a cutscene to end', async () => {
        const wearer = wearerAt(VARROCK, 9);
        const hold = wearer.player.lock.hold('cutscene');
        world.onTick = () => {
            expect(wearer.saved()).toBe(false);
            if (world.waited === 2) {
                hold.release();
            }
        };
        await wearer.struck();
        expect([wearer.saved(), world.waited]).toEqual([true, 5]);
    });

    it('leaves whoever is killed on the way to their death, the ring on', async () => {
        const wearer = wearerAt(VARROCK, 9);
        world.onTick = () => void (combatStateOf(wearer.player).dying = true);
        await wearer.struck();
        expect([wearer.saved(), wearer.worn(), wearer.said]).toEqual([false, true, []]);
        expect(combatStateOf(wearer.player).departure?.away).toBe(false);
    });

    it('leaves the dying, and whoever is on their way out already', async () => {
        const dying = wearerAt(VARROCK, 9);
        combatStateOf(dying.player).dying = true;
        await dying.struck();
        expect(dying.worn()).toBe(true);
        const leaving = wearerAt(VARROCK, 9);
        depart(leaving.player);
        await leaving.struck();
        expect([leaving.worn(), world.waited]).toEqual([true, 0]);
    });
});
