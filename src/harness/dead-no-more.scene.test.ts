import { gameId } from '@engine/config/item-keys';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import { searchesFind } from './util/something-inside';
import { Walker } from './util/walker/walker';

/**
 * What stood on the map with an option that did nothing until the dead clicks were ranked (27 December 2026): the veins of the Abandoned
 * Mine, McGrubor's red vines, the Rogues' Castle's chests and the river above the Baxtorian Falls. Each is clicked where the 435's map has it.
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
        searchesFind('nothing');
        scene = await Scene.create({ seed: 377 });
        scene.placePlayer({ at: { x: 2631, y: 3497 }, skills: { mining: 99, hitpoints: 99, defence: 99 } });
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
            const chest = { x: 3288, y: 3931 };
            await goTo(chest.x - 2, chest.y);
            await walker.use('Chest', 'Open', { near: chest });
            expect(objectsAt(chest.x, chest.y)).toEqual([14774]);
            await walker.use('Chest', 'Search', { near: chest });
            expect(walker.chat.splice(0)).toEqual(['You search the chest but find nothing.']);
            await walker.use('Chest', 'Close', { near: chest });
            expect(objectsAt(chest.x, chest.y)).toEqual([]);
        },
        PLAY,
    );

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
