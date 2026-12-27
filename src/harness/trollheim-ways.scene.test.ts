import * as config from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { leadsTo } from './util/leads-to';
import { questAt } from './util/quest-at';
import { trainedTo } from './util/trained-to';

/**
 * The way over Trollheim, each part clicked in the client: from Burthorpe to the top and back down, with the ground between one way
 * and the next checked to be walkable; and home from the top for a player whom the teleport brings there with no Agility at all.
 */
type Tile = [x: number, y: number];
interface Way {
    id: number;
    option: string;
    from: Tile;
    to: Tile;
}
const TROLL_STRONGHOLD = 'rs:troll_stronghold';
const BURTHORPE: Tile = [2899, 3550];
/** The middle of where Trollheim Teleport lands (magic-teleports.plugin.ts), two tiles round. */
const TOP: Tile = [2890, 3679];
const UP: Way[] = [
    { id: 3723, option: 'Climb', from: [2880, 3593], to: [2880, 3596] },
    { id: 3748, option: 'Climb', from: [2857, 3611], to: [2857, 3613] },
    { id: 3790, option: 'Climb', from: [2858, 3627], to: [2861, 3627] },
    { id: 3791, option: 'Climb', from: [2877, 3623], to: [2880, 3623] },
    { id: 3783, option: 'Open', from: [2896, 3619], to: [2897, 3619] },
    { id: 3786, option: 'Open', from: [2917, 3628], to: [2917, 3629] },
    { id: 3757, option: 'Enter', from: [2904, 3643], to: [2907, 10019] },
    { id: 3758, option: 'Exit', from: [2907, 10035], to: [2908, 3654] },
];
const HOME: Way[] = [
    { id: 3757, option: 'Enter', from: [2908, 3654], to: [2907, 10035] },
    { id: 3758, option: 'Exit', from: [2907, 10019], to: [2904, 3643] },
    { id: 3785, option: 'Open', from: [2916, 3629], to: [2916, 3628] },
    { id: 3782, option: 'Open', from: [2897, 3618], to: [2896, 3618] },
    { id: 3790, option: 'Climb', from: [2880, 3623], to: [2877, 3623] },
    { id: 3791, option: 'Climb', from: [2861, 3627], to: [2858, 3627] },
    { id: 3748, option: 'Climb', from: [2857, 3613], to: [2857, 3611] },
    { id: 3722, option: 'Climb', from: [2880, 3596], to: [2880, 3593] },
];

describe('the way over Trollheim', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let dice: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = (): Tile => [self().position.x, self().position.y];
    const use = async ({ id, option, from }: Way) => {
        self().teleport(new Position(from[0], from[1], 0));
        await time.advance(4);
        const away = (e: { at: { x: number; y: number } }) => Math.abs(e.at.x - from[0]) + Math.abs(e.at.y - from[1]);
        const [way] = (await player.look(8)).entities.filter(e => e.type === 'object' && e.id === id).sort((a, b) => away(a) - away(b));
        expect([id, !!way]).toEqual([id, true]);
        await clickInView(player, time, way.ref, option);
        await time.advance(12);
    };
    const told = async () => JSON.stringify([await player.interfaces(), (await player.look(0)).chat.slice(-3)]);
    const walk = async (from: Tile, ways: Way[], to: Tile) => {
        const { instance } = self();
        let ground = from;
        for (const way of ways) {
            expect([way.id, leadsTo(instance, ground, way.from)]).toEqual([way.id, true]);
            await use(way);
            expect([way.id, where()]).toEqual([way.id, way.to]);
            ground = way.to;
        }
        expect(leadsTo(instance, ground, to)).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103 });
        scene.placePlayer({
            at: { x: BURTHORPE[0], y: BURTHORPE[1] },
            skills: { agility: 15, hitpoints: 99 },
            equipment: { feet: gameId('rs:climbing_boots') },
        });
        ({ player, time } = await scene.begin());
        questAt(self(), TROLL_STRONGHOLD, 'complete');
        await time.advance(2);
    }, 180_000);

    beforeEach(() => {
        trainedTo(self(), 'agility', 15);
        self().skills.setLevel('hitpoints', 99);
        // Every footing kept
        dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
    });

    afterEach(() => {
        dice.mockRestore();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('leads from Burthorpe to the top, and back down', async () => {
        await walk(BURTHORPE, UP, TOP);
        await walk(TOP, HOME, BURTHORPE);
    }, 200_000);

    it('leads home a player with no Agility whom Trollheim Teleport brings up', async () => {
        trainedTo(self(), 'agility', 1);
        trainedTo(self(), 'magic', 99);
        for (const rune of ['rs:law_rune', 'rs:fire_rune']) {
            self().inventory.add({ itemId: config.findItem(rune)!.gameId, amount: 2 });
        }
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(192 << 16) | 492}`);
        await time.advance(8);
        const [x, y] = where();
        expect(Math.max(Math.abs(x - TOP[0]), Math.abs(y - TOP[1]))).toBeLessThanOrEqual(2);
        await walk([x, y], HOME, BURTHORPE);
    }, 200_000);

    it('has rocks that must be climbed: the ground does not lead past them', () => {
        const { instance } = self();
        for (const { id, from, to } of UP.filter(({ option }) => option === 'Climb')) {
            expect([id, leadsTo(instance, from, to)]).toEqual([id, false]);
        }
    });

    it('asks 15 Agility of those going up', async () => {
        trainedTo(self(), 'agility', 14);
        for (const way of [UP[1], UP[2], UP[3]]) {
            await use(way);
            expect([way.id, where()]).toEqual([way.id, way.from]);
            expect(await told()).toContain('You need an Agility level of at least 15 to attempt this.');
        }
    });

    it('drops those who lose their footing where they set off, hurt', async () => {
        dice.mockReturnValue(0.999);
        // Read off the blow: a hitpoint may come back before the player is looked at
        const hits = jest.spyOn(self().actionPipeline, 'call');
        const hurtBy = () =>
            hits.mock.calls.filter(([type]) => type === 'combat_hit').map(([, hit]) => (hit as { hit: { damage: number } }).hit.damage);
        await use(UP[1]);
        expect([where(), hurtBy()]).toEqual([UP[1].from, [3]]);
        expect(await told()).toContain('...but you slip back down.');
        self().skills.setLevel('hitpoints', 99);
        await use(UP[3]);
        // 5% of 99, and one
        expect([where(), hurtBy()]).toEqual([UP[3].from, [3, 5]]);
        hits.mockRestore();
        expect(await told()).toContain('You fall and hurt yourself.');
    });

    it("goes into Eadgar's cave, and out again", async () => {
        await use({ id: 3759, option: 'Enter', from: [2894, 3671], to: [2893, 10074] });
        expect(where()).toEqual([2893, 10074]);
        await use({ id: 3760, option: 'Exit', from: [2893, 10074], to: [2893, 3671] });
        expect(where()).toEqual([2893, 3671]);
    });

    it('turns back those without the boots or the quest, and lets everyone up there home', async () => {
        questAt(self(), TROLL_STRONGHOLD, 0);
        self().equipment.set(equipmentIndex('feet'), null);
        try {
            for (const [way, line] of [
                [UP[0], 'You need climbing boots to negotiate these rocks.'],
                [UP[1], "That looks dangerous. I'll need a good reason before I venture that way."],
                [UP[5], 'defeating Dad!'],
            ] as [Way, string][]) {
                await use(way);
                expect([way.id, where()]).toEqual([way.id, way.from]);
                expect(await told()).toContain(line);
                self().interfaceState.closeAllSlots();
                await time.advance(1);
            }
            await walk(TOP, HOME, BURTHORPE);
        } finally {
            questAt(self(), TROLL_STRONGHOLD, 'complete');
        }
    }, 200_000);
});
