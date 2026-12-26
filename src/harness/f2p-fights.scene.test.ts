import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * One of each family of the free players' monsters that said "You can't attack this npc.", and of the goblins and the dwarf guard
 * that fought as another kind, fought to the death through the client: it swings back with its own weapon, dies as its kind
 * does and leaves its bones, if it has any.
 */
const AT = { x: 3222, y: 3218 };
const FAMILIES: [name: string, key: string, hitpoints: number, attack: number, death: number][] = [
    ['a White Knight', 'rs:white_knight:3349', 52, 406, 836],
    ['a barbarian with an axe', 'rs:barbarian:3246', 24, 2067, 836],
    ['a barbarian with a sword', 'rs:barbarian:3247', 18, 390, 836],
    ['a barbarian with a spear', 'rs:barbarian:3261', 18, 429, 836],
    ['a barbarian archer', 'rs:barbarian:3259', 24, 426, 836],
    ['a cow', 'rs:cow:1767', 8, 59, 62],
    ['a cow calf', 'rs:cow_calf:2310', 6, 59, 62],
    ['a giant rat', 'rs:giant_rat:446', 5, 4933, 4935],
    ['a Falador guard with an axe', 'rs:guard:3230', 22, 395, 836],
    ['a dwarf', 'rs:dwarf:3219', 14, 99, 102],
    ['a dwarf guard', 'rs:guard:3', 16, 99, 102],
    ['a man', 'rs:man:3223', 7, 422, 836],
    ['a drunken man', 'rs:drunken_man', 7, 422, 836],
    ["'Cuffs'", 'rs:cuffs', 7, 422, 836],
    ['a jailed pirate', 'rs:pirate:2695', 20, 422, 836],
    ['a jailed thief', 'rs:thief:2696', 17, 422, 836],
    ['a jailed mugger', 'rs:mugger:2697', 8, 422, 836],
    ['a jailed Black Knight', 'rs:black_knight:2698', 42, 422, 836],
    ['an ice warrior', 'rs:ice_warrior:3073', 59, 391, 843],
    ['a level 5 goblin', 'rs:goblin_with_spear', 12, 310, 313],
    ['a level 13 goblin', 'rs:goblin_with_helmet', 16, 309, 313],
    ['a goblin guard', 'rs:goblin_guard', 43, 310, 313],
];

describe("the free players' monsters", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let foe: Npc | undefined;
    const self = () => scene.world.findPlayer(scene.username)!;

    const watch = async (ticks: number, until: (seen: Observation[]) => boolean): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !until(seen); tick++) {
            seen.push(...((await time.advance(1)).observations as Observation[]));
        }
        return seen;
    };
    const plays =
        (animation: number) =>
        (seen: Observation[]): boolean =>
            seen.some(({ type, animation: id }) => type === 'npc.animation' && Number(id) === animation);

    const fight = async (key: string): Promise<Npc> => {
        self().teleport(new Position(AT.x, AT.y, 0));
        setHitpoints(self(), 99);
        const npc = await scene.world.spawnNpc(key, new Position(AT.x + 1, AT.y, 0), 'WEST', 0, null, { respawn: false });
        foe = npc;
        await time.advance(2);
        const seen = (await player.look(5)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        await player.click(seen.ref, 'Attack');
        return npc;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 141 });
        // Fists and no strength: the monster has time to swing back
        scene.placePlayer({ at: AT, skills: { attack: 99, hitpoints: 99, defence: 1 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    // One left alive by a test that failed would fight on, and in single-way combat nobody else could be fought
    afterEach(async () => {
        if (foe?.exists) {
            foe.despawn();
        }
        await time.advance(9);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(FAMILIES)(
        'fights %s',
        async (_, key, hitpoints, attack, death) => {
            const npc = await fight(key);
            expect(hitpointsOf(npc)).toBe(hitpoints);
            expect(plays(attack)(await watch(30, plays(attack)))).toBe(true);
            // What this death drops, wherever the monster fell: the tile may hold others' bones, and one may have fled
            const drops = jest.spyOn(npc.instance, 'spawnWorldItem');
            setHitpoints(npc, 1);
            expect(plays(death)(await watch(60, plays(death)))).toBe(true);
            await time.advance(6);
            const bones = drops.mock.calls.filter(([item, at]) => {
                const itemId = typeof item === 'number' ? item : item.itemId;
                return itemId === gameId('rs:bones') && at.equals(npc.position);
            });
            drops.mockRestore();
            // An ice warrior leaves nothing certain
            expect(bones).toHaveLength(key.startsWith('rs:ice_warrior') ? 0 : 1);
            expect(npc.exists).toBe(false);
        },
        120_000,
    );

    it('fights the Witch of Draynor Manor, who casts', async () => {
        const npc = await fight('rs:witch:3292');
        expect(hitpointsOf(npc)).toBe(10);
        const casts = (seen: Observation[]) => plays(711)(seen) || plays(717)(seen);
        expect(casts(await watch(30, casts))).toBe(true);
        setHitpoints(npc, 1);
        expect(plays(836)(await watch(60, plays(836)))).toBe(true);
    }, 120_000);
});
