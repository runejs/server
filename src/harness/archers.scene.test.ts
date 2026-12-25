import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const TURN = 6;
const HUMAN_BOW = 426;
const ALL = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99 };
const said = (seen: Observation[], type: string): Observation[] => seen.filter(each => each.type === type);

/** Who holds a bow shoots it: Lost City 377's archer, guard and tower archers, and tip.it of 12 October 2006 of the archer and the towers. */
describe.each([
    // Up on Ardougne castle's roof, and by the Ranging Guild's door
    { who: 'rs:archer', at: { x: 2582, y: 3284, level: 2 }, launch: 18, arrow: 9, animation: HUMAN_BOW, sound: 2693 },
    { who: 'rs:guard:678', at: { x: 2668, y: 3420, level: 0 }, launch: 18, arrow: 9, animation: HUMAN_BOW, sound: 2693 },
    // Falador's guard with the crossbow: his bolt, where he shot arrows
    { who: 'rs:guard:3229', at: { x: 2965, y: 3380, level: 0 }, launch: undefined, arrow: 27, animation: 427, sound: 2695 },
])('$who', ({ who, at, launch, arrow, animation, sound }) => {
    const APART = 4;
    let scene: Scene;
    let time: Lockstep;
    let archer: Npc;
    let seen: Observation[];
    let launched: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 27 });
        scene.placePlayer({ at, skills: ALL, settings: { autoRetaliateEnabled: false } });
        ({ time } = await scene.begin());
        const player = scene.world.findPlayer(scene.username)!;
        const place = [...Array((2 * APART + 1) ** 2).keys()]
            .map(i => [(i % (2 * APART + 1)) - APART, Math.floor(i / (2 * APART + 1)) - APART])
            .filter(([dx, dy]) => Math.max(Math.abs(dx), Math.abs(dy)) === APART)
            .map(([dx, dy]) => new Position(at.x + dx, at.y + dy, at.level))
            .find(tile => canStandAt(player.instance, tile) && hasLineOfSight(player.position, tile, 1, 1, player.instance))!;
        archer = await scene.world.spawnNpc(who, place, 'SOUTH', 0, null, { respawn: false });
        await time.advance(3);
        const graphics = jest.spyOn(archer, 'playGraphics');
        turnOn(archer, player);
        seen = (await time.advance(5 * TURN)).observations;
        launched = graphics.mock.calls.map(([graphic]) => Number(typeof graphic === 'number' ? graphic : graphic.id));
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('shoots from where it stands, every six ticks, with its own arrow and sound', () => {
        const shots = said(seen, 'npc.animation').filter(each => each.index === archer.worldIndex && each.animation === animation);
        expect(shots.length).toBeGreaterThanOrEqual(4);
        expect(shots.slice(1).map((shot, index) => shot.tick - shots[index].tick)).toEqual(shots.slice(1).map(() => TURN));
        expect(said(seen, 'message.CreateProjectile').map(({ gfxId }) => gfxId)).toEqual(expect.arrayContaining([arrow]));
        expect(said(seen, 'message.PlaySound').some(({ soundId }) => soundId === sound)).toBe(true);
        expect([...new Set(launched)]).toEqual(launch === undefined ? [] : [launch]);
        expect(Math.max(Math.abs(archer.position.x - at.x), Math.abs(archer.position.y - at.y))).toBe(APART);
    });
});

describe("the Ranging Guild's towers", () => {
    /** Where the ladder comes up, and each tower's archers. */
    const FOOT = { x: 2667, y: 3429, level: 0 };
    const TOWERS = { north: 'rs:tower_archer', east: 'rs:tower_archer:689', south: 'rs:tower_archer:690', west: 'rs:tower_archer:691' };
    const REINFORCED_AFTER = 30;
    let scene: Scene;
    let time: Lockstep;
    let player: PlayerChannel;
    let seen: Observation[];

    const self = () => scene.world.findPlayer(scene.username)!;
    const archers = (key: string): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.key === key);
    const shouts = (some: Observation[]): unknown[] => said(some, 'npc.chat').map(({ text }) => text);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 688, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: FOOT, skills: ALL, settings: { autoRetaliateEnabled: false } });
        ({ time, player } = await scene.begin());
        const ladder = (await player.look(4)).entities.find(({ type, options }) => type === 'object' && options.includes('Climb-up'))!;
        await player.click(ladder.ref, 'Climb-up');
        seen = (await time.advance(6)).observations;
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('stand three archers each, and the advisors shout it as one comes up', () => {
        expect(self().position.level).toBe(2);
        expect(Object.values(TOWERS).map(key => archers(key).length)).toEqual([3, 3, 3, 3]);
        expect(shouts(seen)).toEqual(expect.arrayContaining(Object.keys(TOWERS).map(name => `The ${name} tower is occupied, get them!`)));
    });

    it.each([
        ['north', 9],
        ['east', 11],
        ['south', 12],
        ['west', 13],
    ] as const)(
        'are shot from, one after the other: the %s one',
        async (name, arrow) => {
            const all = archers(TOWERS[name]);
            const [archer] = all;
            // The side of the central tower nearest them, as they must see and be seen
            const tiles = [...Array(9 * 9).keys()].map(i => new Position(2664 + (i % 9), 3424 + Math.floor(i / 9), 2));
            const near = tiles
                .filter(
                    tile =>
                        canStandAt(self().instance, tile) && all.some(each => hasLineOfSight(tile, each.position, 1, 1, self().instance)),
                )
                .sort((a, b) => a.distanceBetween(archer.position) - b.distanceBetween(archer.position))[0];
            expect(near).toBeDefined();
            self().teleport(near.copy());
            const flying: unknown[] = [];
            for (let tick = 0; tick < 40 && !flying.includes(arrow); tick++) {
                self().skills.setLevel('hitpoints', 99);
                flying.push(...said((await time.advance(1)).observations, 'message.CreateProjectile').map(({ gfxId }) => gfxId));
            }
            expect(flying).toContain(arrow);
            expect(
                all.every(
                    ({ position }) =>
                        position.level === 2 &&
                        Math.max(...[position.x - archer.initialPosition.x, position.y - archer.initialPosition.y].map(Math.abs)) <= 3,
                ),
            ).toBe(true);
        },
        120_000,
    );

    it('are cheered once cleared, by all three at once too, and manned again thirty ticks later', async () => {
        self().teleport(new Position(FOOT.x, FOOT.y, 2));
        await time.advance(2);
        for (const archer of archers(TOWERS.north)) {
            dealDamage(archer, { damage: hitpointsOf(archer), source: self() });
        }
        const heard = (await time.advance(6)).observations;
        const [defeated] = said(heard, 'npc.chat').filter(({ text }) => text === 'The north tower is defeated! Hurray!');
        expect(defeated).toBeDefined();
        expect(archers(TOWERS.north)).toEqual([]);
        const later = (await time.advance(REINFORCED_AFTER)).observations;
        expect(said(heard, 'npc.chat').filter(({ text }) => text === defeated.text)).toHaveLength(1);
        const [reinforced] = said(later, 'npc.chat').filter(
            ({ text }) => text === 'The north tower has received reinforcements, kill them quickly!',
        );
        expect(reinforced.tick - defeated.tick).toBe(REINFORCED_AFTER);
        expect(archers(TOWERS.north)).toHaveLength(3);
    }, 120_000);

    it('are left by the ladder again', async () => {
        const ladder = (await player.look(4)).entities.find(({ type, options }) => type === 'object' && options.includes('Climb-down'))!;
        await player.click(ladder.ref, 'Climb-down');
        await time.advance(6);
        expect(self().position.level).toBe(0);
        expect((await player.look(1)).chat.map(({ text }) => text)).toEqual(
            expect.arrayContaining(['You climb up the ladder.', 'You climb down the ladder.']),
        );
    }, 60_000);
});
