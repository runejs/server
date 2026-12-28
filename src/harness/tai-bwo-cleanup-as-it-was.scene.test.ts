import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { addFavour, cleanupOf } from '@plugins/minigames/tai-bwo-cleanup/favour';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Hands, handsOf } from './util/hands';
import { trainedTo } from './util/trained-to';

/**
 * Tai Bwo Wannai's cleanup held to research/SHOULD-BE-SO-2006.md, list 8, which was made without looking at our code: the rows that no other
 * scene shows, by their numbers there. 2, 9, 14, 15 and most of 6, 13 and 20 are in tai-bwo-cleanup.scene.test.ts. 1 is in
 * jungle-potion-cut-short.scene.test.ts; the planting of 17 cannot be played before Farming is.
 */
describe("Tai Bwo Wannai's cleanup, as it was", () => {
    const LIGHT = { x: 2811, y: 3076 };
    const MEDIUM = { x: 2810, y: 3080 };
    const DENSE = { x: 2813, y: 3087 };
    const KINDS = [
        { name: 'Light Jungle', at: LIGHT, from: { x: 2810, y: 3077 }, level: 10, spar: 'rs:thatch_spar_light' },
        { name: 'Medium Jungle', at: MEDIUM, from: { x: 2811, y: 3079 }, level: 20, spar: 'rs:thatch_spar_med' },
        { name: 'Dense Jungle', at: DENSE, from: { x: 2814, y: 3087 }, level: 35, spar: 'rs:thatch_spar_dense' },
    ];
    const FENCE = { x: 2812, y: 3072 };
    const BY_THE_FENCE = { x: 2812, y: 3074 };
    /** The rotten fence, its three steps and the whole one. */
    const FENCES = [9025, 9026, 9027, 9028, 9029];
    const IN_THE_OPEN = { x: 2815, y: 3081 };
    const PLANT = { x: 2816, y: 3081 };
    const FIRE = { x: 2813, y: 3079 };
    const IN_THE_GROVE = { x: 2821, y: 3078 };
    const TEAK = { x: 2822, y: 3078 };
    const FAVOUR_TEXT = '%1 %';
    const FAVOUR = { varp: 535, from: 2, mask: 0x3ff };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;

    const xp = (skill: Skill): number => i.self().skills.get(skill).exp;
    const level = (skill: Skill, to: number): void => trainedTo(i.self(), skill, to);
    const standsAt = async ({ x, y }: { x: number; y: number }): Promise<number[]> =>
        (await player.look(8)).entities.flatMap(({ type, id, at }) => (type === 'object' && id && at.x === x && at.y === y ? [id] : []));
    /** The favour as the client draws it: "%1 %" on the screen, with the value it holds for it (varbit 907). */
    const favourShown = async (): Promise<number | null> => {
        const drawn = ((await player.interfaces()).widgets.walkable ?? []).some(({ text }) => text === FAVOUR_TEXT);
        return drawn ? ((await player.varp(FAVOUR.varp)).value >> FAVOUR.from) & FAVOUR.mask : null;
    };
    /** Something that comes out of the jungle, set down beside the player; what its menu says, and what it leaves when it is killed. */
    const killed = async (key: string, name: string): Promise<{ menu: string; left: string[] }> => {
        const { x, y } = IN_THE_OPEN;
        await i.put(IN_THE_OPEN);
        const npc = await scene.world.spawnNpc(key, new Position(x + 1, y, 0), 'WEST', 0, null, { respawn: false });
        await time.advance(2);
        const menu = (await i.menuOf(name)).join();
        const before = new Set((await player.look(8)).groundItems.map(({ ref }) => ref));
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Attack');
        for (let tick = 0; tick < 200 && npc.exists; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        const left = (await player.look(8)).groundItems.filter(({ ref }) => !before.has(ref)).map(each => each.name ?? '');
        return { menu, left };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 808 });
        scene.placePlayer({
            at: IN_THE_OPEN,
            skills: { hitpoints: 99, woodcutting: 99, cooking: 99 },
            quests: { 'rs:jungle_potion': 'complete' },
            settings: { runEnabled: false },
        });
        scene.spawnObject({ id: 9033, at: PLANT });
        scene.spawnObject({ id: 2732, at: FIRE });
        await scene.spawnNpc('rs:unnamed_2528', { x: 2815, y: 3083 });
        await scene.spawnNpc('rs:unnamed_2516', { x: 2812, y: 3081 });
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
        cleanupOf(i.self()).told = true;
    }, 180_000);

    afterEach(() => {
        jest.restoreAllMocks();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('3: the machete must be wielded, not in the pack, and anybody may wield it', async () => {
        await i.give('rs:machete');
        await i.put(KINDS[0].from);
        await i.at(KINDS[0].name, LIGHT, 'Hack');
        await i.reads('You need to be holding a machete to cut away this jungle.');
        expect((await player.look(0)).skills.attack.baseLevel).toBe(1);
        await i.item('rs:machete', 'Wield');
        expect(i.self().isItemEquipped(gameId('rs:machete'))).toBe(true);
    }, 120_000);

    it('4: light jungle from Woodcutting 10, medium from 20 and dense from 35, and more experience the denser it is', async () => {
        const forASection: number[] = [];
        for (const { name, at, from, level: needs, spar } of KINDS) {
            await i.put(from);
            level(Skill.WOODCUTTING, needs - 1);
            await i.at(name, at, 'Hack');
            await i.reads(`You need a Woodcutting level of ${needs} to cut through this jungle.`);
            level(Skill.WOODCUTTING, needs);
            // Nothing comes out of it, and every blow tells
            jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.99);
            const rolls = jest.requireActual<typeof import('@engine/world/skill-util/stat-random')>('@engine/world/skill-util/stat-random');
            jest.spyOn(rolls, 'statRandom').mockReturnValue(true);
            const before = xp(Skill.WOODCUTTING);
            await i.at(name, at, 'Hack');
            for (let tick = 0; tick < 60 && !(await i.has(spar)); tick++) {
                await time.advance(1);
            }
            expect(await i.has(spar)).toBe(1);
            forASection.push(xp(Skill.WOODCUTTING) - before);
            // They hack on until they turn to something else, and with the world's own dice something may burst out at them, to follow them all the scene
            i.self().interrupt('interaction');
            await time.advance(1);
            jest.restoreAllMocks();
        }
        expect(forASection).toEqual([...forASection].sort((one, other) => one - other));
        expect(new Set(forASection).size).toBe(KINDS.length);
    }, 240_000);

    it('6, 7, 8: the rotten fence is mended step by step, the end is told, and the same piece is reinforced on and on', async () => {
        await i.put(BY_THE_FENCE);
        await i.give('rs:thatch_spar_light', 6);
        const seen = new Set<number>();
        await i.at('Rotten village fence', FENCE, 'Repair');
        for (let tick = 0; tick < 90 && !seen.has(9029); tick++) {
            (await standsAt(FENCE)).filter(id => FENCES.includes(id)).forEach(id => seen.add(id));
            await time.advance(1);
        }
        expect([...seen]).toEqual(FENCES);
        expect(await i.hearOut([], 20)).toContain(
            'You have fixed this fence now, click on it again to reinforce it or select another fence to repair.',
        );
        const before = (await i.has('rs:thatch_spar_light')) + (await i.has('rs:thatch_spar_med')) + (await i.has('rs:thatch_spar_dense'));
        expect(before).toBeGreaterThanOrEqual(2);
        i.chat.splice(0);
        await i.at('Village fence', FENCE, 'Reinforce');
        await i.reads('You need some thatching spars in order to repair this fence.', 150);
        expect(await standsAt(FENCE)).toContain(9029);
    }, 240_000);

    it('10, 11: the mosquitoes, the snake and the spider, of level 20, 35 and 44, and what they leave', async () => {
        [Skill.ATTACK, Skill.STRENGTH, Skill.DEFENCE].forEach(skill => i.self().skills.setExp(skill, 13_034_431));
        [Skill.ATTACK, Skill.STRENGTH, Skill.DEFENCE].forEach(skill => level(skill, 99));
        const agility = xp(Skill.AGILITY);
        const mosquitoes = await killed('rs:mosquito_swarm:2495', 'Mosquito swarm');
        expect(mosquitoes.menu).toContain('level-20');
        expect(mosquitoes.left).toEqual(['Proboscis']);
        await i.reads('You gain experience in agility for defeating such an agile foe.');
        expect(xp(Skill.AGILITY) - agility).toBe(75);
        const snake = await killed('rs:bush_snake', 'Bush Snake');
        expect(snake.menu).toContain('level-35');
        expect(snake.left).toContain('Snake hide');
        const spider = await killed('rs:jungle_spider:2491', 'Jungle spider');
        expect(spider.menu).toContain('level-44');
        expect(spider.left).toEqual(['Spider carcass']);
    }, 300_000);

    it("12, 13: the Broodoo's victim is of level 60, and the green one takes the antipoison", async () => {
        await i.put(IN_THE_OPEN);
        const { x, y } = IN_THE_OPEN;
        const victim = await scene.world.spawnNpc('rs:broodoo_victim:2499', new Position(x + 1, y, 0), 'WEST', 0, null, { respawn: false });
        await time.advance(2);
        expect((await i.menuOf('Broodoo victim')).join()).toContain('level-60');
        await i.give('rs:antipoison_4');
        const before = victim.skills.get(Skill.HITPOINTS).level;
        await i.useOn('rs:antipoison_4', 'Broodoo victim');
        await i.reads('The entity snatches the potion and drinks some.');
        await time.advance(2);
        expect(victim.skills.get(Skill.HITPOINTS).level).toBeLessThan(before);
        expect(await i.has('rs:antipoison_3')).toBe(1);
        victim.despawn();
    }, 180_000);

    it('16: a spider on a skewer is roasted on a fire, and eaten', async () => {
        await i.put({ x: FIRE.x + 1, y: FIRE.y });
        await i.give('rs:spider_on_stick');
        await i.useAt('rs:spider_on_stick', 'Fire', FIRE, 'Examine');
        for (let tick = 0; tick < 20 && !(await i.has('rs:spider_on_stick:6297')); tick++) {
            await time.advance(1);
        }
        await i.item('rs:spider_on_stick:6297');
        expect(await i.has('rs:spider_on_stick:6297')).toBe(0);
    }, 120_000);

    it('17: the goutweed is dug up with a spade', async () => {
        await i.put({ x: PLANT.x - 1, y: PLANT.y });
        await i.give('rs:spade');
        await i.useAt('rs:spade', 'Gout Tuber Plant', PLANT, 'Examine');
        await i.reads('You dig up the plant and find a tuber.');
        expect(await i.has('rs:gout_tuber')).toBe(1);
    }, 120_000);

    it('18, 19: the favour stands on the screen and rises, and a villager thanks for it once, and another after them', async () => {
        await i.put(IN_THE_OPEN);
        const cleanup = cleanupOf(i.self());
        cleanup.points = 0;
        cleanup.spent = {};
        addFavour(i.self(), 500);
        await time.advance(1);
        expect(await favourShown()).toBe(50);
        addFavour(i.self(), 250);
        await time.advance(1);
        expect(await favourShown()).toBe(75);
        const sticks = async (): Promise<number> => i.has('rs:trading_sticks');
        expect(await i.talkTo('Murcaily')).toContain('trading sticks. Your remaining favour totals');
        const once = await sticks();
        expect(once).toBeGreaterThan(0);
        expect(await i.talkTo('Murcaily', ["I've been doing some work around the village."])).toContain(
            "I've already given you some trading sticks",
        );
        expect(await sticks()).toBe(once);
        // Half the time she offers them of her own accord, else to who brings it up: here she never does by herself
        jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.99);
        expect(await i.talkTo('Safta Doc', ["I've been doing some work around the village."])).toContain(
            "Yeah, you've been doing a lot of good work around here.",
        );
        expect(await sticks()).toBeGreaterThan(once);
    }, 240_000);

    it("20: the grove's teak falls to an ordinary axe", async () => {
        cleanupOf(i.self()).paid = true;
        level(Skill.WOODCUTTING, 99);
        i.self().inventory.clear();
        await i.put(IN_THE_GROVE);
        await i.give('rs:rune_axe');
        await i.at('Teak', TEAK, 'Chop down');
        for (let tick = 0; tick < 100 && !(await i.has('rs:teak_logs')); tick++) {
            await time.advance(1);
        }
        expect(await i.has('rs:teak_logs')).toBe(1);
    }, 180_000);
});
