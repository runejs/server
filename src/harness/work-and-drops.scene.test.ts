import { gameId } from '@engine/config/item-keys';
import { Kitchen } from './cooking-kitchen';
import { Scene } from './scene';

const INVENTORY_TAB = 3;

/**
 * What breaks off work that goes on by itself (research/WORLD-RULES.md): a step always, 76 of 78 recorded; a drop not what is being
 * made, whose next piece comes on its beat (cooking 3 of 3, fletching 6 of 6; cap1102 t9906, cap3276 t5685).
 */
describe('cooking that goes on by itself', () => {
    const RAW = 'rs:raw_shrimp';
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(97);
    }, 240_000);
    afterAll(() => kitchen.close());

    /** Cooks what is carried, does something in the tick after the second is done, and says how many ticks after the first each was. */
    const beats = async (meanwhile: () => Promise<unknown>, ticks = 24): Promise<number[]> => {
        await kitchen.carry(RAW, RAW, RAW, RAW, 'rs:bones');
        await kitchen.cookMany(RAW, 'All');
        const done: number[] = [];
        let { experience } = kitchen;
        for (let tick = 1; tick <= ticks; tick++) {
            await kitchen.time.advance(1);
            if (kitchen.experience !== experience) {
                ({ experience } = kitchen);
                done.push(tick);
                if (done.length === 2) {
                    await meanwhile();
                }
            }
        }
        return done.map(tick => tick - done[0]);
    };

    it('keeps its beat when something is dropped', async () => {
        const drops = async () => {
            await kitchen.player.openTab(INVENTORY_TAB);
            await kitchen.player.click(`item:${kitchen.held.indexOf('rs:bones')}`, 'Drop');
        };
        expect(await beats(drops)).toEqual([0, 3, 7, 11]);
        expect(kitchen.held).not.toContain('rs:bones');
    }, 120_000);

    it('stops at a step', async () => {
        const { x, y } = kitchen.cook.position;
        expect(await beats(() => kitchen.player.walkTo(x + 1, y))).toEqual([0, 3]);
    }, 120_000);
});

describe('mining that goes on by itself', () => {
    // Adamantite at level 70 takes many rolls: the pick swings on for long enough to do something else
    const ROCK = { id: 2105, at: { x: 3222, y: 3220 } };
    let scene: Scene;
    let begun: Awaited<ReturnType<Scene['begin']>>;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 106 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { mining: 70 },
            equipment: { main_hand: gameId('rs:bronze_pickaxe') },
            inventory: [gameId('rs:bones')],
        });
        scene.spawnObject(ROCK);
        begun = await scene.begin();
    }, 240_000);
    afterAll(() => scene.destroy());

    /** Whether the pick still swings five ticks after something else was done, begun anew before it. */
    const swingsOnAfter = async (meanwhile: () => Promise<unknown>): Promise<boolean> => {
        const { player, time } = begun;
        await player.click(`object:${ROCK.id}@${ROCK.at.x},${ROCK.at.y}`, 'Mine');
        await time.until({ observation: 'self.animation', maxTicks: 10 });
        await time.advance(3);
        await meanwhile();
        await time.advance(2);
        const swings = jest.spyOn(self(), 'playSound');
        await time.advance(5);
        const heard = swings.mock.calls.length;
        swings.mockRestore();
        return heard > 0;
    };

    it('stops at a step', async () => {
        const { x, y } = self().position;
        expect(await swingsOnAfter(() => begun.player.walkTo(x - 1, y))).toBe(false);
    }, 120_000);

    it('and at a drop, as ours has it: no recording tells', async () => {
        const drops = async () => {
            await begun.player.openTab(INVENTORY_TAB);
            await begun.player.click(`item:${self().inventory.findIndex(gameId('rs:bones'))}`, 'Drop');
        };
        expect(await swingsOnAfter(drops)).toBe(false);
        expect(self().inventory.has(gameId('rs:bones'))).toBe(false);
    }, 120_000);
});
