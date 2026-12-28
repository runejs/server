import { gameId } from '@engine/config/item-keys';
import { turnClock } from '@engine/world/actor/tick-queue';
import * as chance from '@engine/world/skill-util/stat-random';
import { BOOK_INTERFACE, NEXT_PAGE } from '@plugins/items/books/book-reader';
import { stageOf, update, visitOf } from '@plugins/quests/shades-of-mortton/stages';
import { ALTAR, placeOf, repairStateOf, templeIn } from '@plugins/quests/shades-of-mortton/temple/temple';
import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Shades of Mort'ton, all of it, on foot and by clicks: Herbi Flax's house, the two men, five shades, the temple, a pyre and the catacombs. What
 * must be so is plans/server/review/shades-should-be-so.md, made before it was built from one recording of the whole quest (OSRS 1846, ticks 7134 to
 * 10440), films of 2006 and 2007 and Lost City 289. The temple is built with ten hands here, by the server's own config; what one alone
 * comes to is in shades-of-mortton-alone.
 */
describe("Shades of Mort'ton", () => {
    const PLAY = 1_800_000;
    const HANDS = 10;
    const FLAXS_HOUSE = { x: 3482, y: 3278 };
    const RAZMIRE = /razmire/i;
    const ULSQUIRE = /ulsquire/i;
    const TEMPLE = { x: 3506, y: 3312 };
    const Seq = { hands: 832, mixes: 363, lights: 733 };
    const Sound = {
        grind: 2608,
        pours: 1772,
        liquid: 2401,
        brick: 1768,
        logs: 1771,
        pick: 2581,
        lit: 2596,
        puff: 1930,
        locked: 2402,
        doors: 71,
    };
    const COMPLETE_JINGLE = 154;
    const ALTAR_AT = { x: 3506, y: 3316 };
    const PYRE = { x: 3507, y: 3276 };
    /** Round the temple from the way in. */
    const PIECES = [
        [3505, 3314],
        [3504, 3314],
        [3504, 3315],
        [3504, 3316],
        [3504, 3317],
        [3504, 3318],
        [3505, 3318],
        [3506, 3318],
        [3507, 3318],
        [3508, 3318],
        [3508, 3317],
        [3508, 3316],
        [3508, 3315],
        [3508, 3314],
        [3507, 3314],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const now = (): number => walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
    const stage = (): number => stageOf(walker.me);
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const gives = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const experience = (skill: 'crafting' | 'herblore' | 'firemaking' | 'prayer'): number => walker.me.skills[skill].exp;
    const waitsUntil = async (isSo: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !isSo(); tick++) {
            await walker.step();
        }
        expect(isSo()).toBe(true);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 339, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        serverConfig.templeBuilderHands = HANDS;
        scene.placePlayer({
            at: FLAXS_HOUSE,
            skills: { attack: 90, strength: 90, defence: 90, hitpoints: 99, crafting: 84, herblore: 40, firemaking: 80 },
            quests: { 'rs:priest_in_peril': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: { itemId: gameId('rs:rune_scimitar'), amount: 1 } },
            inventory: ['rs:vial:water', 'rs:vial:water', 'rs:ashes', 'rs:ashes', 'rs:tinderbox', 'rs:logs'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        serverConfig.templeBuilderHands = undefined;
        await scene?.destroy();
    });

    it(
        "begins with the last page of Herbi Flax's diary, off the shelf of his house",
        async () => {
            expect(said(await walker.use('Shelf', 'Search'))).toContain('You find an interesting looking book on the shelf.');
            await walker.use('Shelf', 'Search');
            expect(heard('You find nothing useful here.')).toHaveLength(1);
            expect(said(await walker.use('Smashed table', 'Search'))).toContain('You find a selection of herbs.');
            await walker.use('Smashed table', 'Search');
            expect(heard('You search the table but find nothing.')).toHaveLength(1);
            expect([walker.count('rs:grimy_tarromin'), walker.count('rs:herb:1533')]).toEqual([2, 1]);

            await walker.item('rs:diary:3395', 'Read');
            await walker.outcome([], 2);
            expect(said(await walker.screen())).toContain('worried about the mists');
            for (let opening = 1; opening < 13; opening++) {
                expect(stage()).toBe(0);
                await walker.press(BOOK_INTERFACE, NEXT_PAGE);
                await walker.step(2);
            }
            expect(said(await walker.screen())).toContain('Index of Solution');
            expect([stage(), await varp(339)]).toEqual([5, 5]);
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'makes the serum, ashes or herb first, and only once it is read of',
        async () => {
            for (let herb = 0; herb < 2; herb++) {
                await walker.item('rs:grimy_tarromin', 'Identify');
                await walker.step(2);
            }
            await walker.combine('rs:tarromin', 'rs:vial:water');
            journal.splice(0);
            const before = experience('herblore');
            await walker.combine('rs:ashes', 'rs:unfinished_potion:95');
            const [made] = heard('You make serum 207.');
            expect(ticksOf(journal, 'gesture', Seq.mixes)).toEqual([made]);
            expect(ticksOf(journal, 'sound', Sound.grind)).toEqual([made]);
            expect([stage(), experience('herblore') - before]).toEqual([10, 50]);
            await walker.combine('rs:ashes', 'rs:vial:water');
            expect(heard('You mix the ashes into the water.')).toHaveLength(1);
            await walker.combine('rs:tarromin', 'rs:unfinished_potion:3406');
            expect(walker.count('rs:serum_207_3')).toBe(2);
        },
        PLAY,
    );

    it(
        'has Razmire make sense only to whoever has cured him, and for two hundred ticks',
        async () => {
            await walker.go(3488, 3292, 1);
            expect(said(await walker.talk(RAZMIRE))).toContain("This person doesn't make any sense at all.");
            const cured = await walker.useOn('rs:serum_207_3', RAZMIRE, 'npc', {
                choices: ['What are all these shadowy creatures?', "Yes, I'll dispatch those dark and evil creatures."],
            });
            const from = now();
            expect(said(cured)).toContain("Ah, excellent, you've made your own serum and it seems to work well!");
            expect(said(cured)).toContain("Great, that's what I wanted to hear.");
            expect([stage(), walker.count('rs:serum_207_2'), (await varp(340)) & 15]).toEqual([15, 1, 12]);
            expect(said(await walker.talk(RAZMIRE, [], 'Trade-General-Store'))).toContain('Have you killed those Shades yet?');
            await waitsUntil(() => visitOf(walker.me).curedUntil.razmire === undefined, 210);
            expect(now() - from).toBeLessThanOrEqual(202);
            await walker.step(2);
            expect((await varp(340)) & 15).toBe(4);
            expect(said(await walker.talk(RAZMIRE))).toContain("This person doesn't make any sense at all.");
        },
        PLAY,
    );

    it(
        'counts five shades, each in the tick after it is gone',
        async () => {
            const lines = ['one Shade!', 'two Shades!', 'three Shades!', 'four Shades!', 'all five Shades!'];
            for (const [killed, line] of lines.entries()) {
                await walker.go(3487, 3288, 4);
                await walker.fight(/loar/i);
                await waitsUntil(() => heard(`That's ${line}`).length === 1, 40);
                expect(stage()).toBe(20 + killed * 5);
                walker.me.skills.hitpoints.level = 99;
                if (walker.count('rs:loar_remains') <= killed) {
                    await walker.take('rs:loar_remains');
                }
            }
            expect(walker.count('rs:loar_remains')).toBe(5);
        },
        PLAY,
    );

    it(
        'takes the remains to Razmire, who opens his shops, and to Ulsquire, who tells of the temple',
        async () => {
            await walker.go(3488, 3292, 1);
            const talk = said(await walker.useOn('rs:serum_207_2', RAZMIRE, 'npc', { choices: ['Can I see the building store please?'] }));
            expect(talk).toContain("Ah, it's you, how's it going?");
            expect(talk).toContain('Yes I have actually!');
            expect(talk).toContain('Razmire takes two Shade remains.');
            expect([stage(), walker.count('rs:loar_remains')]).toEqual([45, 3]);
            expect(said(await walker.screen())).toContain('Razmire Builders Merchants.');
            await walker.closeScreen();
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: 50_000 });

            await walker.go(3496, 3289, 1);
            const first = said(await walker.useOn('rs:serum_207_3', ULSQUIRE, 'npc'));
            expect(first).toContain('You show the shade remains to the priest. He wanders off to study the bones.');
            expect([stage(), walker.count('rs:loar_remains'), (await varp(340)) & 3]).toEqual([47, 2, 3]);
            const second = said(await walker.talk(ULSQUIRE, ['What can you tell me about that temple?', 'Ok, thanks']));
            expect(second).toContain('limestone bricks, swamp paste and timber beams');
            expect(stage()).toBe(50);
        },
        PLAY,
    );

    it(
        'builds the temple by a try every four ticks, for half of what is spent, until all fifteen pieces are whole',
        async () => {
            await walker.go(TEMPLE.x, TEMPLE.y);
            expect(said(await walker.use(/wall/i, 'Repair', { near: { x: 3505, y: 3314 } }))).toContain('You need a hammer');
            gives('rs:flamtaer_hammer');
            expect(said(await walker.use(/wall/i, 'Repair', { near: { x: 3505, y: 3314 } }))).toContain('Resources needed');
            gives('rs:timber_beam', 'rs:limestone_brick');
            walker.me.giveItem({ itemId: gameId('rs:swamp_paste'), amount: 10 });
            await walker.go(TEMPLE.x, TEMPLE.y);
            journal.splice(0);
            const before = experience('crafting');
            const { instance } = walker.me;
            await clicksWall(PIECES[0]);
            await waitsUntil(() => ticksOf(journal, 'experience', 'crafting').length > 2, 40);
            expect(stage()).toBe(55);
            expect([walker.count('rs:timber_beam'), walker.count('rs:limestone_brick'), walker.count('rs:swamp_paste')]).toEqual([0, 0, 5]);
            const works = ticksOf(journal, 'gesture', Seq.hands);
            const tries = ticksOf(journal, 'experience', 'crafting');
            expect([...new Set(tries.map(tick => (tick - works[0]) % 4))]).toEqual([3]);
            expect(works.length).toBeGreaterThan(8);
            expect(experience('crafting') - before).toBeGreaterThanOrEqual(3.5 * 3);
            // The shades come, and everything is built all the same: from piece to piece as each is whole
            await buildsItWhole();
            const { strength, heights } = templeIn(instance);
            expect(`${strength} ${heights.join(' ')}`).toMatch(/( 10){15}$/);
            expect(stage()).toBe(60);
            expect(heard('You are now allowed to light the holy fire altar.')).toHaveLength(1);
            expect(templeIn(instance).altar).toBe(ALTAR.sanctified);
            expect(repairStateOf(instance)).toBe(100);
            expect(ticksOf(journal, 'sound', Sound.brick).length).toBeGreaterThan(14);
        },
        PLAY,
    );

    it(
        'lights the altar and has oil and serum made holy in its flame',
        async () => {
            const { instance } = walker.me;
            gives('rs:olive_oil_4', 'rs:serum_207_3');
            await walker.closeScreen();
            const lit = () => templeIn(instance).altar === ALTAR.burning;
            const always = jest.spyOn(chance, 'statRandom').mockReturnValue(true);
            journal.splice(0);
            const before = experience('firemaking');
            const inFlame = async (item: string) => {
                for (let tries = 0; tries < 12 && walker.count(item) > 0; tries++) {
                    walker.me.skills.hitpoints.level = 99;
                    visitOf(walker.me).sanctity = Math.max(visitOf(walker.me).sanctity, 900);
                    if (!lit()) {
                        await buildsItWhole();
                        await walker.use('Fire altar', 'Light', { near: ALTAR_AT, quiet: 5 }).catch(() => undefined);
                    }
                    await walker.useOn(item, /fire altar/i, 'object', { near: ALTAR_AT }).catch(() => undefined);
                }
                expect(walker.count(item)).toBe(0);
            };
            await inFlame('rs:olive_oil_4');
            const [attempt] = heard('You attempt to light the fire altar.');
            expect(heard('You light the temple fire.')[0] - attempt).toBeGreaterThanOrEqual(3);
            expect((experience('firemaking') - before) % 100).toBe(0);
            expect([stage(), walker.count('rs:sacred_oil_4')]).toEqual([65, 1]);
            expect(ticksOf(journal, 'sound', Sound.pours)[0]).toBe(heard('You carefully sanctify the oil in the sacred flame.')[0]);
            await inFlame('rs:serum_207_3');
            expect(walker.count('rs:serum_208_3')).toBe(1);
            expect((await varp(340)) & 128).toBe(128);
            always.mockRestore();
        },
        PLAY,
    );

    it(
        'cremates a shade: logs, remains, fire, the spirit two ticks after it and what is left four later',
        async () => {
            const always = jest.spyOn(chance, 'statRandom').mockReturnValue(true);
            journal.splice(0);
            await walker.combine('rs:sacred_oil_4', 'rs:logs');
            expect(heard('You use the Sacred oil(4) on the Logs and get Pyre logs.')).toHaveLength(1);
            expect([stage(), walker.count('rs:sacred_oil_2'), walker.count('rs:pyre_logs')]).toEqual([70, 1, 1]);
            await walker.go(3506, 3279, 1);
            await walker.useOn('rs:pyre_logs', 'Funeral Pyre', 'object', { near: PYRE });
            expect([stage(), ((await varp(340)) >>> 9) & 31]).toEqual([75, 23]);
            expect(ticksOf(journal, 'sound', Sound.logs)).toEqual(heard('You put some logs on the pyre.'));
            await walker.useOn('rs:loar_remains', 'Funeral Pyre', 'object', { near: PYRE });
            expect(ticksOf(journal, 'sound', Sound.pick)).toEqual(heard('You place the shades remains on the logs.'));
            const [fire, prayer] = [experience('firemaking'), experience('prayer')];
            await walker.use('Funeral Pyre', 'Light', { near: PYRE, quiet: 12 });
            const [attempt] = heard('You attempt to light the funeral pyre.');
            const [lit] = ticksOf(journal, 'sound', Sound.lit);
            expect(lit - attempt).toBe(3);
            expect(ticksOf(journal, 'gesture', Seq.lights)).toEqual([attempt]);
            expect(ticksOf(journal, 'sound', Sound.puff)).toEqual([lit + 6]);
            expect([experience('firemaking') - fire, experience('prayer') - prayer]).toEqual([50, 33]);
            expect([stage(), ((await varp(340)) >>> 9) & 31]).toEqual([80, 0]);
            always.mockRestore();
        },
        PLAY,
    );

    it(
        'hears of the lair from Razmire, cured for good, and ends with Ulsquire',
        async () => {
            // In to him: he keeps to his house, and its door may have been shut
            await walker.go(3488, 3295);
            const razmire = said(await walker.useOn('rs:serum_208_3', RAZMIRE, 'npc', { choices: ['Ok, thanks.'] }));
            expect(razmire).toMatch(/Razmire gives you \d+ gold coins\./);
            expect(razmire).toContain('The entrance to the Shade Lair is due North of my shop.');
            await walker.go(3496, 3289);
            const [crafting, herblore] = [experience('crafting'), experience('herblore')];
            journal.splice(0);
            const ulsquire = said(await walker.useOn('rs:serum_208_2', ULSQUIRE, 'npc'));
            expect(ulsquire).toMatch(/Ulsquire gives you \d+ gold coins\./);
            expect(ulsquire).toContain('Great! Well done my friend!');
            expect(ticksOf(journal, 'jingle', COMPLETE_JINGLE)).toHaveLength(1);
            expect([stage(), await varp(339)]).toEqual([85, 85]);
            expect([experience('crafting') - crafting, experience('herblore') - herblore]).toEqual([2000, 2000]);
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'goes down into the catacombs with a key, through a door that wants a better one, and opens a chest',
        async () => {
            // They open from the north
            await walker.go(3485, 3322);
            await walker.use('Wooden doors', 'Open');
            expect(heard('The door seems locked. Perhaps you need a key.')).toHaveLength(1);
            gives('rs:bronze_key_red');
            journal.splice(0);
            await walker.use('Wooden doors', 'Open');
            expect(walker.at).toEqual({ x: 3493, y: 9725, level: 0 });
            // OSRS 1858, t15240 to 15242
            const [unlocked] = heard('You use your Shade key to unlock the door.');
            expect(ticksOf(journal, 'sound', Sound.locked)).toEqual([unlocked]);
            expect(ticksOf(journal, 'sound', Sound.doors)).toEqual([unlocked + 1]);
            await walker.use('Solid steel door', 'Open', { near: { x: 3493, y: 9712 } });
            expect(heard('You need a key to open this door.')).toHaveLength(1);
            // The chests of a metal lie behind a door of it
            const within = { near: { x: 3479, y: 9723 } };
            await walker.go(3479, 9723);
            await walker.use('Solid bronze door', 'Open', within);
            expect([walker.at.x, heard('You open the ominous tomb door.').length]).toEqual([3478, 1]);
            // Its two shades set upon whoever comes in, and a blow shuts the box
            for (const shade of scene.world.npcList.filter(npc => npc?.key.startsWith('rs:phrin_') && npc.position.x < 3479)) {
                shade.kill(false);
            }
            const stands = watchesOpenChest();
            const found = said(await walker.use('Bronze Chest', 'Open', { near: { x: 3475, y: 9726 } }));
            await walker.step(5);
            // And t15278 to 15282
            expect(stands).toEqual([stands[0], stands[0] + 4]);
            expect(walker.count('rs:bronze_key_red')).toBe(0);
            expect(found).toMatch(/doses of swamp paste/);
            await walker.go(3478, 9723);
            await walker.use('Solid bronze door', 'Open', within);
            expect([walker.at.x, heard('You walk back through the ominous door.').length]).toEqual([3479, 1]);
            await walker.go(3493, 9725, 1);
            await walker.use('Solid bronze door', 'Open', { near: { x: 3493, y: 9726 } });
            expect(walker.at).toEqual({ x: 3485, y: 3322, level: 0 });
        },
        PLAY,
    );

    it(
        'pours two serums together, and cures a villager for fifty ticks',
        async () => {
            const { inventory } = walker.me;
            inventory.clear();
            gives('rs:serum_207_2', 'rs:serum_207_3');
            await walker.step();
            journal.splice(0);
            // OSRS 1846, t7391, but for its "four": the films of the time have the figure
            await walker.combine('rs:serum_207_2', 'rs:serum_207_3');
            const [poured] = heard('You have combined the liquid into 4 doses.');
            expect(ticksOf(journal, 'sound', Sound.liquid)).toEqual([poured]);
            expect([walker.count('rs:serum_207_4'), walker.count('rs:serum_207_1')]).toEqual([1, 1]);

            const AFFLICTED = 'rs:afflicted';
            const HERSELF = 'rs:mort_ton_local';
            const villager = scene.world.findNpcsByKey(AFFLICTED).find(npc => npc.exists)!;
            await walker.go(villager.position.x, villager.position.y, 2);
            journal.splice(0);
            let cured = 0;
            const changeType = villager.changeType.bind(villager);
            villager.changeType = key => {
                cured ||= now();
                changeType(key);
            };
            const thanked = said(await walker.useOn('rs:serum_207_4', villager.id, 'npc'));
            expect(thanked).toContain('Oh... thank you, you used the serum on me. Here have something for your trouble.');
            expect(thanked).toContain('The local gives you');
            // Nothing is heard of it: OSRS 3088, t3515
            expect(ticksOf(journal, 'sound', Sound.pours)).toEqual([]);
            expect(walker.count('rs:serum_207_3')).toBe(1);
            const one = scene.world.findNpcsByKey(HERSELF).filter(npc => npc.exists);
            expect(one).toHaveLength(1);
            await waitsUntil(() => (one[0].key as string) === AFFLICTED, 60);
            expect(now() - cured).toBeGreaterThanOrEqual(50);
            expect(now() - cured).toBeLessThanOrEqual(52);
        },
        PLAY,
    );

    /** The world's ticks in which the open chest is put down and taken away, from now on. */
    const watchesOpenChest = (): number[] => {
        const seen: number[] = [];
        const { instance } = walker.me;
        for (const name of ['spawnGameObject', 'despawnGameObject'] as const) {
            const method = instance[name].bind(instance);
            instance[name] = (object: Parameters<typeof method>[0]) => {
                if (object.objectId === 4131) {
                    seen.push(scene.world.currentTick);
                }
                return method(object);
            };
        }
        return seen;
    };
    const isWholeNow = (): boolean => templeIn(walker.me.instance).altar !== ALTAR.broken;
    /** From piece to piece, on from each as it is whole, with all that is wanted for it. */
    const buildsItWhole = async (): Promise<void> => {
        for (let round = 0; round < 12 && !isWholeNow(); round++) {
            for (const piece of PIECES) {
                const isBuilt = () => heightAt(piece[0], piece[1]) === 10;
                if (isWholeNow() || isBuilt()) {
                    continue;
                }
                walker.me.skills.hitpoints.level = 99;
                update(walker.me, { resources: 15_000 });
                await clicksWall(piece);
                await waitsUntilOr(isBuilt, 20);
            }
        }
    };
    /** One click on a piece from outside it, and no waiting for the work to end. */
    const clicksWall = async ([x, y]: number[]): Promise<void> => {
        const outside = [x + Math.sign(x - ALTAR_AT.x), y + Math.sign(y - ALTAR_AT.y)];
        await walker.go(outside[0], outside[1], 1);
        for (let turn = 0; turn < 30; turn++) {
            const wall = await walker.seen(/wall/i, 'object', { near: { x, y } });
            const menu = wall && (await player.menuFor(wall.ref).catch(() => null));
            const row = menu?.menu.find(({ option }) => /^(Repair|Reinforce)/.test(option));
            if (
                wall &&
                row &&
                (await player.click(wall.ref, row.option).then(
                    () => true,
                    () => false,
                ))
            ) {
                return;
            }
            await player.camera('left', 20);
            await walker.step();
        }
        throw new Error(`No way to click the wall at ${x},${y}`);
    };
    const heightAt = (x: number, y: number): number => templeIn(walker.me.instance).heights[placeOf({ x, y })];
    const waitsUntilOr = async (isSo: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !isSo(); tick++) {
            await walker.step();
        }
    };
});
