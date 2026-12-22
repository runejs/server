import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Kalphite Hive and Lair (LC 377 area_kalphite, the OSRS wiki's stats): peopled as LC 377's map has them; each
 * kind fights back with its mandibles or its claws and its own sound; the soldiers go for a weak player unprovoked and
 * poison them; the Hive's workers leave a player be.
 */
const AT = { x: 3222, y: 3218 };

describe('the Kalphite Hive and Lair', () => {
    let scene: Scene;
    let counts: Record<string, number>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 499, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: AT });
        await scene.begin();
        counts = {};
        for (const npc of activeWorld.npcList) {
            if (npc?.exists && npc.key.startsWith('rs:kalphite')) {
                const where = `${npc.key}@${npc.position.level}`;
                counts[where] = (counts[where] ?? 0) + 1;
            }
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("defends against ranged as LC 377 has it (the OSRS wiki's single value is gone)", () => {
        const ranged = (key: string) =>
            npcDetailsOf(activeWorld.npcList.find(npc => npc?.exists && npc.key === key)!)?.defensiveStats?.ranged;
        expect(['rs:kalphite_worker', 'rs:kalphite_soldier', 'rs:kalphite_guardian', 'rs:kalphite_guardian:1157'].map(ranged)).toEqual([
            10, 50, 50, 50,
        ]);
    });

    it("is multi-way, the Hive and the Queen's chamber both (LC 377 multiway.csv)", () => {
        expect(inMultiwayArea(new Position(3483, 9510, 2))).toBe(true);
        expect(inMultiwayArea(new Position(3474, 9496, 0))).toBe(true);
    });

    it('holds its workers, soldiers, guardians and larvae', () => {
        expect(counts).toEqual({
            'rs:kalphite_worker@2': 13,
            'rs:kalphite_soldier@2': 7,
            'rs:kalphite_guardian@2': 2,
            'rs:kalphite_guardian:1157@0': 2,
            'rs:kalphite_larva@2': 4,
            'rs:kalphite_larva@0': 6,
            'rs:kalphite_queen@0': 1,
        });
    });
});

describe.each([
    ['a worker', 'rs:kalphite_worker', 'Kalphite Worker', 571],
    ['a soldier', 'rs:kalphite_soldier', 'Kalphite Soldier', 567],
    ['a guardian', 'rs:kalphite_guardian', 'Kalphite Guardian', 560],
])('%s struck', (_name, key, name, sound) => {
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 503 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 } });
        await scene.spawnNpc(key, { x: AT.x + 2, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const npc = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Attack');
        seen = (await time.advance(20)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fights back with its mandibles or its claws, and its own sound', () => {
        expect(seen.some(o => o.type === 'npc.animation' && [1184, 1185].includes(Number(o.animation)))).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === sound)).toBe(true);
    });
});

describe('a soldier beside a weak player', () => {
    let scene: Scene;
    let poison: number;
    let struck: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 509 });
        scene.placePlayer({ at: AT, skills: { defence: 1 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:kalphite_soldier', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        scene.world.findPlayer(scene.username)!.skills.setLevel('hitpoints', 2000);
        const seen = (await time.advance(40)).observations;
        struck = seen.some(o => o.type === 'self.hit' && Number(o.damage) > 0);
        poison = scene.truth().player.combat.poison;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('attacks unprovoked and poisons', () => {
        expect(struck).toBe(true);
        expect(poison).toBeGreaterThan(0);
    });
});

/** A larva runs from a player it sees within five tiles (LC 377's playerescape). */
describe('a larva near a player', () => {
    let scene: Scene;
    let before: number;
    let after: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 541 });
        scene.placePlayer({ at: AT });
        const larva = await scene.spawnNpc('rs:kalphite_larva', { x: AT.x + 3, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        const gap = () => Math.max(Math.abs(larva.position.x - AT.x), Math.abs(larva.position.y - AT.y));
        before = gap();
        await time.advance(10);
        after = gap();
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('runs from them', () => {
        // Spawned three tiles off; it may have run a step by the time the scene begins
        expect(after).toBeGreaterThan(before);
        // As far as its reach from home lets it (spawned with no wander: two tiles beyond its spawn)
        expect(after).toBeGreaterThanOrEqual(5);
    });
});

describe('a Hive worker beside a weak player', () => {
    let scene: Scene;
    let struck: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 521 });
        scene.placePlayer({ at: AT, skills: { defence: 1 } });
        await scene.spawnNpc('rs:kalphite_worker', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { time } = await scene.begin();
        struck = (await time.advance(20)).observations.some(o => o.type === 'self.hit');
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves them be', () => {
        expect(struck).toBe(false);
    });
});

/** Uses the inventory slot `slot` on the object `id`, as a player does: Use, then the object's Use row. */
const useOn = async (player: PlayerChannel, time: Lockstep, slot: number, id: number): Promise<void> => {
    await player.openTab(3);
    await time.advance(1);
    await player.click(`item:${slot}`, 'Use');
    await time.advance(1);
    const target = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
    const row = (await player.menuFor(target.ref)).menu.find(each => each.option.startsWith('Use'))!;
    await player.click(target.ref, row.option);
};

const objectNear = async (player: PlayerChannel, id: number) =>
    (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === id);

describe.each([
    [
        'the desert down into the Hive',
        { x: 3226, y: 3106, level: 0 },
        3827,
        3828,
        3829,
        { x: 3483, y: 9510, level: 2 },
        { x: 3226, y: 3108, level: 0 },
    ],
    [
        "the Hive down into the Queen's chamber",
        { x: 3507, y: 9499, level: 2 },
        3830,
        3831,
        3832,
        { x: 3508, y: 9493, level: 0 },
        { x: 3508, y: 9497, level: 2 },
    ],
])('the tunnel from %s', (_name, start, bare, roped, exit, below, above) => {
    let scene: Scene;
    let ropesLeft: number;
    let tied: boolean;
    let already: boolean;
    let down: { x: number; y: number; level: number };
    let up: { x: number; y: number; level: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 523 });
        const rope = findItem('rs:rope')!.gameId;
        scene.placePlayer({
            at: start,
            inventory: [
                { itemId: rope, amount: 1 },
                { itemId: rope, amount: 1 },
            ],
        });
        const { player, time } = await scene.begin();
        const me = () => scene.world.findPlayer(scene.username)!;
        const ropeSlot = () => me().inventory.items.findIndex(item => item?.itemId === rope);
        await useOn(player, time, ropeSlot(), bare);
        await time.advance(8);
        tied = (await objectNear(player, roped)) !== undefined;
        ropesLeft = me().inventory.amount(rope);
        await useOn(player, time, ropeSlot(), roped);
        already = (await time.advance(8)).observations.some(
            o => o.type === 'message.ReceiveChatboxMessage' && o.message === "There's already a rope attached to this entrance.",
        );
        await player.click((await objectNear(player, roped))!.ref, 'Climb-down');
        await time.advance(8);
        down = scene.truth().player.position;
        await player.click((await objectNear(player, exit))!.ref, 'Climb-up');
        await time.advance(8);
        up = scene.truth().player.position;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a rope, refuses a second, and goes down and up', () => {
        expect(tied).toBe(true);
        expect(ropesLeft).toBe(1);
        expect(already).toBe(true);
        expect(down).toEqual(expect.objectContaining(below));
        expect(up).toEqual(expect.objectContaining(above));
    });
});
