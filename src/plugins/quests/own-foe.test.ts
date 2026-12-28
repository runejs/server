import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { comesFor, foeOf, isFoeOf, staysOn } from './own-foe';

const world = { currentTick: 0, spawnNpc: jest.fn(), playerOnline: jest.fn() };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return world;
    },
}));
// A stay never ends here by itself; a wait before one comes is let go by the test
const waits: (() => void)[] = [];
jest.mock('@engine/world/task', () => ({ schedule: () => new Promise<void>(resolve => waits.push(resolve)) }));
jest.mock('@engine/world/actor/util', () => ({ isNpc: () => true }));
jest.mock('@plugins/combat/core/attack-rules', () => ({ setAttackRule: jest.fn() }));
jest.mock('@plugins/combat/core/combat-state', () => ({ isDying: () => false }));
jest.mock('@plugins/combat/core/squares', () => ({ freeTileAround: () => null }));

describe("a player's own foe", () => {
    // Set as the module is read, and forgotten by the mock before the first test
    const [, rule] = jest.mocked(setAttackRule).mock.calls[0];
    const GHOST = 'rs:the_draugen';
    const KNIGHT = 'rs:koschei_the_deathless';
    const coming = { refusal: 'Not yours.', stays: 1000 };

    const someone = () => {
        const outgoingPackets = { showNpcHintIcon: jest.fn(), hideHintIcon: jest.fn() };
        return { position: new Position(0, 0, 0), instance: {}, onLeave: () => () => undefined, outgoingPackets } as unknown as Player;
    };
    const monster = (key: string): Npc => {
        const left: (() => void)[] = [];
        const npc = {
            key,
            exists: true,
            onLeave: (listener: () => void) => left.push(listener),
            despawn: () => {
                npc.exists = false;
                left.forEach(listener => listener());
            },
        };
        return npc as unknown as Npc;
    };

    beforeEach(() => {
        waits.length = 0;
        world.playerOnline.mockReset().mockReturnValue(true);
        world.spawnNpc.mockReset().mockImplementation(async (key: string) => monster(key));
    });

    it('is asked for by its own forms: that of one quest is not that of another', async () => {
        const player = someone();
        const ghost = await comesFor(player, GHOST, coming);
        const knight = await comesFor(player, KNIGHT, coming);
        expect(foeOf(player, [KNIGHT])).toBe(knight);
        expect(foeOf(player, [GHOST])).toBe(ghost);
        expect(foeOf(someone(), [GHOST])).toBeUndefined();
        expect([isFoeOf(ghost!, player), isFoeOf(ghost!, someone())]).toEqual([true, false]);
    });

    it('comes once for whoever calls it twice before it is there', async () => {
        const player = someone();
        const first = comesFor(player, GHOST, { ...coming, wait: 1 });
        const second = comesFor(player, GHOST, { ...coming, wait: 1 });
        waits.forEach(goesOn => goesOn());
        expect(await second).toBeUndefined();
        const ghost = await first;
        expect(ghost).toBeDefined();
        expect(await comesFor(player, GHOST, coming)).toBeUndefined();
        expect(world.spawnNpc).toHaveBeenCalledTimes(1);
        // Gone, it may come again
        ghost!.despawn();
        expect(await comesFor(player, GHOST, coming)).toBeDefined();
    });

    it('comes as often as it is called where it is one of many, each for the same player', async () => {
        const player = someone();
        const birds: (Npc | undefined)[] = [];
        for (let bait = 0; bait < 3; bait++) {
            birds.push(await comesFor(player, GHOST, { ...coming, isOneOfMany: true }));
        }
        expect(new Set(birds).size).toBe(3);
        expect(birds.every(bird => isFoeOf(bird!, player))).toBe(true);
    });

    it('refuses anybody else, in the same words or by who asks, and never its own player', async () => {
        const [player, other] = [someone(), someone()];
        const ghost = await comesFor(player, GHOST, coming);
        const knight = await comesFor(player, KNIGHT, { ...coming, refusal: who => (who === other ? 'Nor yours.' : '') });
        const asked = [ghost!, knight!].flatMap(foe => [player, other].map(who => rule(who, foe, 'other', 'click')));
        expect(asked).toEqual([undefined, 'Not yours.', undefined, 'Nor yours.']);
    });

    it('stays away from whoever has gone meanwhile, and can be called again', async () => {
        const player = someone();
        const comes = comesFor(player, GHOST, { ...coming, wait: 1, isWanted: () => false });
        waits.forEach(goesOn => goesOn());
        expect(await comes).toBeUndefined();
        expect(world.spawnNpc).not.toHaveBeenCalled();
        expect(await comesFor(player, GHOST, coming)).toBeDefined();
    });

    it('goes when its time is up, which can be put off', async () => {
        const player = someone();
        world.currentTick = 0;
        const ghost = await comesFor(player, GHOST, coming);
        const passes = async (tick: number): Promise<void> => {
            world.currentTick = tick;
            waits.splice(0).forEach(goesOn => goesOn());
            await new Promise(process.nextTick);
        };
        staysOn(ghost!, 1500);
        await passes(1000);
        expect(ghost!.exists).toBe(true);
        await passes(1500);
        expect(ghost!.exists).toBe(false);
        world.currentTick = 0;
    });

    it('takes the arrow with it that points at it, and no other', async () => {
        const player = someone();
        const { showNpcHintIcon, hideHintIcon } = player.outgoingPackets;
        const ghost = await comesFor(player, GHOST, coming);
        const knight = await comesFor(player, KNIGHT, { ...coming, hasArrow: true });
        expect(showNpcHintIcon).toHaveBeenCalledWith(knight);
        ghost!.despawn();
        expect(hideHintIcon).not.toHaveBeenCalled();
        knight!.despawn();
        expect(hideHintIcon).toHaveBeenCalledTimes(1);
    });
});
