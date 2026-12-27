import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { Scene } from './scene';
import { trainedTo } from './util/trained-to';
import { Walker } from './util/walker/walker';

/**
 * What stood on the map with an option that did nothing until the dead clicks were ranked (27 December 2026): the veins of the Abandoned
 * Mine, McGrubor's red vines, the Rogues' Castle's chests, the food counter of Gu'Tanoth and the river above the Baxtorian Falls. Each
 * is clicked where the 435's map has it.
 */
describe('things on the map that answered nothing', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let walker: Walker;

    const objectsAt = (x: number, y: number, level = 0) => {
        const { me } = walker;
        return me.instance.getTileModifications(new Position(x, y, level)).mods.spawnedObjects.map(({ objectId }) => objectId);
    };
    const goTo = async (x: number, y: number, level = 0) => {
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
        walker.chat.splice(0);
    };
    const carries = (...keys: string[]) => {
        walker.me.inventory.clear();
        keys.forEach(key => walker.me.inventory.add({ itemId: gameId(key), amount: 1 }));
    };
    const experience = (skill: Skill) => walker.me.skills.get(skill).exp;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 377 });
        scene.placePlayer({ at: { x: 2631, y: 3497 }, skills: { mining: 99, thieving: 15, hitpoints: 99, defence: 99 } });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    describe("McGrubor's red vines", () => {
        const VINE = { x: 2631, y: 3498 };

        it(
            'give a worm to whoever has a spade, and none to whoever has not',
            async () => {
                await goTo(2631, 3497);
                carries();
                await walker.use('Vine', 'Check', { near: VINE });
                expect(walker.chat.splice(0)).toEqual(['You need a spade to dig up this vine.']);
                carries('rs:spade');
                await walker.use('Vine', 'Check', { near: VINE });
                expect(walker.chat.splice(0)).toEqual([
                    'You use your spade with the vine.',
                    'You dig in amongst the vines.',
                    'You find a red vine worm.',
                ]);
                await walker.useOn('rs:spade', 'Vine', 'object', { near: VINE });
                expect(walker.count('rs:red_vine_worm')).toBe(2);
            },
            PLAY,
        );

        it(
            'give none to a full pack',
            async () => {
                carries('rs:spade', ...new Array(27).fill('rs:bronze_dagger'));
                await walker.use('Vine', 'Check', { near: VINE });
                expect(walker.chat.splice(0)).toContain('You do not have enough space to carry this.');
                expect(walker.count('rs:red_vine_worm')).toBe(0);
            },
            PLAY,
        );
    });

    describe('the veins of the Abandoned Mine', () => {
        it.each([
            ['tin', { x: 2723, y: 4492 }, 'rs:tin_ore', 17.5],
            ['coal', { x: 2763, y: 4438 }, 'rs:coal', 50],
        ])(
            '%s is prospected and mined, and leaves the bare vein',
            async (name, at, ore, exp) => {
                carries('rs:rune_pickaxe');
                await goTo(at.x, at.y);
                await walker.use('Mineral vein', 'Prospect', { near: at, quiet: 6 });
                expect(walker.chat.splice(0)).toContain(`This rock contains ${name}.`);
                const before = experience(Skill.MINING);
                await walker.use('Mineral vein', 'Mine', { near: at, quiet: 8 });
                expect(walker.chat.splice(0)).toContain(`You manage to mine some ${name}.`);
                expect(walker.count(ore)).toBe(1);
                expect(experience(Skill.MINING) - before).toBe(exp);
            },
            PLAY,
        );
    });

    it(
        "opens, searches and shuts a chest of the Rogues' Castle",
        async () => {
            const chest = { x: 3290, y: 3927 };
            await goTo(chest.x, chest.y + 1);
            await walker.use('Chest', 'Open', { near: chest });
            expect(objectsAt(chest.x, chest.y)).toEqual([14774]);
            await walker.use('Chest', 'Search', { near: chest });
            expect(walker.chat.splice(0)).toEqual(['You find nothing.']);
            await walker.use('Chest', 'Close', { near: chest });
            expect(objectsAt(chest.x, chest.y)).toEqual([]);
        },
        PLAY,
    );

    describe("Gu'Tanoth's food counter", () => {
        const COUNTER = { x: 2513, y: 3036 };
        const EMPTY_COUNTER = 2792;
        let trader: Npc;
        /** The trader where he is put, and staying there. */
        const traderAt = async (x: number, y: number) => {
            trader.haltRandomMovement();
            trader.walkingQueue.clear();
            trader.teleport(new Position(x, y));
            await walker.step(2);
        };

        beforeAll(async () => {
            await goTo(COUNTER.x, COUNTER.y + 1);
            carries();
            trader = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:ogre_trader:875')!;
        }, PLAY);

        it('has its trader behind it', () => {
            const { x, y } = trader.initialPosition;
            expect([x, y]).toEqual([2513, 3034]);
        });

        it(
            'gives a rock cake while he looks away, and stands empty eleven ticks',
            async () => {
                await traderAt(2520, 3030);
                const before = experience(Skill.THIEVING);
                await walker.use('Counter', 'Steal-from', { near: COUNTER, quiet: 2 });
                expect(walker.chat.splice(0)).toEqual(['You cautiously grab a cake from the stall.']);
                expect(walker.count('rs:rock_cake')).toBe(1);
                expect(experience(Skill.THIEVING) - before).toBe(6.5);
                expect(objectsAt(COUNTER.x, COUNTER.y)).toEqual([EMPTY_COUNTER]);
                await walker.step(12);
                expect(objectsAt(COUNTER.x, COUNTER.y)).toEqual([]);
            },
            PLAY,
        );

        it(
            'gives none to whoever is no thief',
            async () => {
                trainedTo(walker.me, Skill.THIEVING, 14);
                const said = await walker.use('Counter', 'Steal-from', { near: COUNTER });
                trainedTo(walker.me, Skill.THIEVING, 15);
                expect(said.join(' ')).toContain('You need a Thieving level of 15 to steal from this stall.');
                expect(walker.count('rs:rock_cake')).toBe(1);
            },
            PLAY,
        );

        it(
            'has him go for a thief he can walk to',
            async () => {
                await goTo(COUNTER.x - 1, COUNTER.y);
                await traderAt(2512, 3034);
                const said = await walker.use('Counter', 'Steal-from', { near: COUNTER, quiet: 6 });
                expect(said).toEqual(['Ogre trader Grr! Get your hands off those cakes!']);
                expect(walker.count('rs:rock_cake')).toBe(1);
                expect(combatStateOf(trader).target).toBe(walker.me);
            },
            PLAY,
        );
    });

    it(
        'has whoever swims from the bank above the falls washed ashore below, as from the rock',
        async () => {
            await goTo(2512, 3478);
            await walker.use('River', 'Swim', { near: { x: 2512, y: 3475 }, quiet: 12 });
            expect(walker.chat.splice(0)).toEqual([
                'It looks like a long distance, but you swim out into the water.',
                'The current is too strong, you feel yourself being pulled under',
                'You are washed downstream but feel lucky to be alive.',
            ]);
            expect(walker.at.y).toBeLessThan(3440);
        },
        PLAY,
    );
});
