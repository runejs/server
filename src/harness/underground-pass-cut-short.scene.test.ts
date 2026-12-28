import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import {
    ELEMENTS,
    Item,
    OFFERINGS,
    ORBS,
    QUEST_ID,
    Stage,
    dollIsWhole,
    isDone,
    isOnDoll,
    notesOf,
    stageOf,
} from '@plugins/quests/underground-pass/stages';
import { WHISPERS } from '@plugins/quests/underground-pass/voices';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Underground Pass otherwise than it is meant: every obstacle slipped on, what is lost, what is left out, a full pack, and gone from the world in the
 * middle. At every stage: can they go on? The page: plans/server/review/quest-underground-pass.md, section 6.
 */
describe('Underground Pass, cut short', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let hero: Fighter;
    let channel: PlayerChannel;
    let lines: string[];

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const carries = (...keys: string[]): void => {
        walker.me.inventory.clear();
        walker.me.equipment.clear();
        keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        return lines.slice(before).filter(line => !WHISPERS.includes(line));
    };
    const at = (x: number, y: number, quiet = 6): { near: { x: number; y: number }; quiet: number } => ({ near: { x, y }, quiet });
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    const hale = (): void => walker.me.skills.setLevel('hitpoints', 900);
    const inQuest = (stage: number | 'complete', metadata = {}): void =>
        questAt(walker.me, QUEST_ID, stage, {
            grid: [1, 1, 1],
            burnt: [...ORBS],
            offered: [...OFFERINGS],
            metMadKoftik: true,
            ...metadata,
        });
    /** Tries an obstacle from the same tile until they slip on it, and says how that is told. */
    const slips = async (from: [number, number, number?], act: () => Promise<unknown>, line: string): Promise<string[]> => {
        walker.me.skills.setLevel('agility', 1);
        for (let tries = 0; tries < 60; tries++) {
            hale();
            await put(...from);
            const told = await since(act);
            if (told.includes(line)) {
                return told;
            }
        }
        throw new Error(`Never "${line}"`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 164, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2494, y: 9716 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, magic: 60, ranged: 40 },
        });
        scene.placeSecondPlayer({ at: { x: 2145, y: 4647 }, skills: { hitpoints: 99 } });
        const begun = await scene.begin();
        ({ time } = begun);
        channel = begun.player;
        walker = new Walker(scene, channel, time);
        hero = new Fighter(scene, time, begun.second!);
        questAt(walker.me, 'rs:biohazard', 'complete');
        lines = told(walker.me);
        hale();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is swallowed by the swamp, and climbs out of the pit below it beside the way in',
        async () => {
            inQuest(Stage.metKoftik);
            await put(2473, 9717);
            const swallowed = await since(() => walker.use(3263, 'Cross', { quiet: 8 }));
            expect(swallowed.slice(-2)).toEqual(['You tumble deep into the crevasse.', 'You land battered and bruised at the base.']);
            expect(stands()).toEqual([2485, 9649, 0]);
            await put(2443, 9654);
            await walker.use(3265, 'Climb', { quiet: 6 });
            expect(stands()).toEqual([2482, 9715, 0]);
        },
        PLAY,
    );

    it(
        'slips on a slide, from the swing, from the ledge, off a narrow bridge and in a gap, and is hurt and no more',
        async () => {
            inQuest(Stage.inCavern);
            await slips([2479, 9721], () => walker.use(3309, 'Climb-over', at(2478, 9721)), '...but you slip back down.');
            expect(stands()).toEqual([2479, 9721, 0]);

            const swings = async (): Promise<void> => {
                carries(Item.rope);
                await walker.useOn(Item.rope, 'Rock', 'object', at(2460, 9699, 8));
            };
            await slips([2462, 9698], swings, 'You try to swing but fall in to the darkness.');
            expect([...stands(), walker.count(Item.rope)]).toEqual([2485, 9649, 0, 0]);

            await slips([2375, 9644], () => walker.use(3238, 'Cross', at(2374, 9644)), 'You fall in to the rat pit.');
            expect(stands()).toEqual([2373, 9642, 0]);

            await slips([2379, 9634], () => walker.use(3276, 'Cross', at(2380, 9634, 8)), '...and fall off it.');
            expect(stands()).toEqual([2380, 9632, 0]);

            await slips([2161, 4724, 1], () => walker.use(3254, 'Cross', at(2158, 4724)), '... but you slip and tumble into the darkness.');
            expect([[2335, 9821, 0].join(), [2333, 9866, 0].join()]).toContain(stands().join());
        },
        PLAY,
    );

    it(
        'has the doll and the book again of Niloof, at both stages they are wanted, and at their feet without room',
        async () => {
            for (const stage of [Stage.hasDoll, Stage.facedIban]) {
                inQuest(stage);
                carries();
                await put(2316, 9807);
                await walker.talk('Niloof');
                expect([walker.count(Item.doll), walker.count(Item.history)]).toEqual([1, 1]);
            }
            inQuest(Stage.hasDoll);
            fillPack(walker.me);
            await walker.talk('Niloof');
            expect([atFeet(walker.me, Item.doll), atFeet(walker.me, Item.history)]).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'has no blood of Kalrag without the doll, and nothing of the chest, the tomb and the cage without what they want',
        async () => {
            inQuest(Stage.hasDoll);
            carries('rs:rune_scimitar');
            await walker.item('rs:rune_scimitar', 'Wield');
            await put(2355, 9908);
            hale();
            const slain = await since(async () => {
                await walker.fight('Kalrag');
                await time.advance(8);
            });
            expect(slain).toContain("You dare not collect any without Iban's doll.");
            expect(isOnDoll(walker.me, 'blood')).toBe(false);

            await put(2131, 4707, 1);
            hale();
            const before = hitpointsOf(walker.me);
            expect(await since(() => walker.use(3352, 'Search', { quiet: 10 }))).toContain('...But you find nothing.');
            expect(hitpointsOf(walker.me)).toBeLessThanOrEqual(before - 10);

            inQuest(Stage.metNiloof);
            carries(Item.brew);
            await put(2355, 9801);
            expect(await since(() => walker.useOn(Item.brew, 'Tomb', 'object'))).toContain('... but it seems such a waste.');
            expect(walker.count(Item.brew)).toBe(1);
        },
        PLAY,
    );

    it(
        'keeps out of the temple whoever wears more than the two robes, and once it is all done everybody',
        async () => {
            inQuest(Stage.hasDoll);
            carries(Item.robeTop, Item.robeSkirt, 'rs:rune_scimitar');
            for (const [key, option] of [
                [Item.robeTop, 'Wear'],
                [Item.robeSkirt, 'Wear'],
                ['rs:rune_scimitar', 'Wield'],
            ]) {
                await walker.item(key, option);
                await walker.step(2);
            }
            await put(2145, 4648, 1);
            expect(await since(() => walker.use('Door', 'Open', at(2143, 4648)))).toContain('Only followers of Zamorak may enter.');
            const slot = walker.me.equipment.items.findIndex(item => item?.itemId === gameId('rs:rune_scimitar'));
            walker.me.equipment.remove(slot);
            inQuest('complete');
            expect(await since(() => walker.use('Door', 'Open', at(2143, 4648)))).toContain('...You cannot enter.');
            expect(walker.at.x).toBeGreaterThan(2143);
        },
        PLAY,
    );

    it(
        'is asked by the grid again who logs out on it, and stands on this side or that of whatever they were in the middle of',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.overBridge, { grid: [5, 5, 5] });
            hero.player.skills.setLevel('hitpoints', 2000);
            // On the one way that bears for them, and that way is another when they come back
            hero.player.teleport(new Position(2475, 9681, 0));
            await time.advance(3);
            expect(hero.player.position.y).toBe(9681);
            questAt(hero.player, QUEST_ID, Stage.overBridge, { grid: [1, 1, 1] });
            await hero.isTakenOut();
            await hero.comesBack();
            await time.advance(6);
            expect(hero.player.position.y).toBeLessThan(9570);

            const isObject =
                (wanted: number) =>
                ({ type, id }: EntityView): boolean =>
                    type === 'object' && id === wanted;
            for (const [id, option, from, ticks, comesTo] of [
                [3235, 'Squeeze-through', [2451, 9688], 5, [2451, 9694]],
                [3337, 'Pull', [2466, 9673], 4, [2464, 9677]],
                [3241, 'Pull', [2437, 9716], 5, [2447, 9716]],
            ] as const) {
                hero.player.teleport(new Position(from[0], from[1], 0));
                await time.advance(3);
                await hero.clicks(option, isObject(id));
                await time.advance(ticks);
                expect(hero.stands().held).toBe(true);
                await hero.isTakenOut();
                await hero.comesBack();
                expect([hero.player.position.x, hero.player.position.y, hero.stands().held]).toEqual([...comesTo, false]);
            }
        },
        PLAY,
    );

    it(
        'leaves where they woke up whoever is killed in the rush over the bridge, which they have not crossed',
        async () => {
            const { player } = hero;
            questAt(player, QUEST_ID, Stage.metKoftik, { grid: [1, 1, 1] });
            player.inventory.clear();
            player.equipment.clear();
            for (const key of ['rs:shortbow', 'rs:bronze_fire_arrows_lit']) {
                player.giveItem({ itemId: gameId(key), amount: 1 });
                await hero.channel.openTab(3);
                await time.advance(1);
                await hero.channel.click(`item:${player.inventory.findIndex(gameId(key))}`, 'Wield');
                await time.advance(2);
            }
            player.skills.setLevel('ranged', 500);
            const said = told(player);
            player.teleport(new Position(2454, 9723, 0));
            await time.advance(3);
            await hero.clicks('Fire-at', ({ type, id }) => type === 'object' && id === 3340);
            for (let tick = 0; tick < 12 && !said.includes('The arrow impales the rope support.'); tick++) {
                await time.advance(1);
            }
            await time.advance(2);
            await hero.dies();
            await time.advance(30);
            expect(said).toContain('The arrow impales the rope support.');
            expect(said).not.toContain('You rush across the bridge.');
            expect(player.position.y).toBeLessThan(4000);
            expect(hero.stands().held).toBe(false);
            expect(stageOf(player)).toBe(Stage.metKoftik);
        },
        PLAY,
    );

    it(
        'has slain Iban who leaves the world with the doll in the air, with his staff and thrown clear of the temple',
        async () => {
            const { player } = hero;
            questAt(player, QUEST_ID, Stage.facedIban, { onDoll: [...ELEMENTS] });
            expect(dollIsWhole(player)).toBe(true);
            player.inventory.clear();
            player.skills.setLevel('hitpoints', 2000);
            [Item.doll].forEach(key => player.giveItem({ itemId: gameId(key), amount: 1 }));
            player.teleport(new Position(2138, 4648, 1));
            await time.advance(2);
            const isWell = ({ type, id }: EntityView): boolean => type === 'object' && id === 3359;
            const throwsDoll = async (): Promise<void> => {
                const well = await hero.inReach('Examine', isWell);
                await hero.channel.openTab(3);
                await time.advance(1);
                await hero.channel.click(`item:${player.inventory.findIndex(gameId(Item.doll))}`, 'Use');
                await time.advance(1);
                await hero.channel.click(well, 'Use');
            };
            for (let tries = 0; tries < 30 && player.inventory.has(Item.doll); tries++) {
                await throwsDoll().catch(() => undefined);
                await time.advance(3);
            }
            expect([player.inventory.has(Item.doll), stageOf(player)]).toEqual([false, Stage.ibanIsDead]);
            await hero.isTakenOut();
            await hero.comesBack();
            const back = hero.player;
            expect(stageOf(back)).toBe(Stage.ibanIsDead);
            expect(['rs:ibans_staff', 'rs:death_rune', 'rs:fire_rune'].map(key => back.inventory.amount(gameId(key)))).toEqual([1, 15, 30]);
            expect([back.position.x, back.position.y, back.position.level]).toEqual([2482, 9607, 0]);
        },
        PLAY,
    );

    it(
        'spends a charge of the staff a blast, has none left at last, and fills it at the well',
        async () => {
            inQuest('complete');
            carries(Item.staff);
            for (const [key, amount] of [
                ['rs:fire_rune', 100],
                ['rs:death_rune', 100],
            ] as const) {
                walker.me.giveItem({ itemId: gameId(key), amount });
            }
            await put(2374, 9717);
            expect(await since(() => walker.useOn(Item.staff, 'Well', 'object', { quiet: 5 }))).toContain(
                '...And feel the power of Zamorak flow through you.',
            );
            expect(await since(() => walker.item(Item.staff, 'Check').then(() => time.advance(2)))).toEqual([
                'You have 120 charges left on the staff.',
            ]);

            await walker.item(Item.staff, 'Wield');
            await put(2425, 9720);
            const casts = async (): Promise<string[]> =>
                since(async () => {
                    hale();
                    const spell = `widget:${(192 << 16) | 387}`;
                    const harry = (await channel.look(10)).entities.find(({ type, name }) => type === 'npc' && name === 'Sir Harry')!;
                    await channel.openTab(6);
                    await time.advance(1);
                    await channel.scroll(spell);
                    await channel.click(spell);
                    await channel.click(harry.ref, 'Cast');
                    await time.advance(8);
                });
            const charges = (): unknown => walker.me.savedMetadata.ibansStaffCharges;
            await casts();
            expect(charges()).toBe(119);
            walker.me.savedMetadata.ibansStaffCharges = 0;
            expect(await casts()).toContain('You have no charges left on the staff.');
        },
        PLAY,
    );

    it(
        'is answered by Kamen and by a slave though they have taken a step while the other took his time',
        async () => {
            const { me } = walker;
            /** As whoever they talk to holds them for a moment, they come to stand a tile further on. */
            const stepsAside = (): void => {
                const holds = me.delayManager.scriptDelay.bind(me.delayManager);
                const spy = jest.spyOn(me.delayManager, 'scriptDelay').mockImplementationOnce(ticks => {
                    spy.mockRestore();
                    const held = holds(ticks);
                    const from = me.position.copy();
                    me.teleport(freeTileAround(me, me.position, 1, 1)!);
                    expect(me.position.equals(from)).toBe(false);
                    return held;
                });
            };
            inQuest(Stage.metNiloof);
            hale();
            // In his hut, whose door is shut
            await put(2325, 9799);
            stepsAside();
            const drunk = heard(await walker.talk('Kamen', ['No thanks.', 'No thanks.']));
            expect(drunk).toContain("Ooooh, my head ...I'm fried.");
            expect(drunk).toContain('Well come back any time.');

            await put(2391, 9656);
            stepsAside();
            expect(await walker.talk('Slave')).not.toEqual([]);
        },
        PLAY,
    );

    it(
        'has a broken staff of a disciple who has lost theirs, and it mended for two hundred thousand',
        async () => {
            inQuest('complete');
            carries('rs:rune_scimitar');
            await walker.item('rs:rune_scimitar', 'Wield');
            await put(2149, 4649, 1);
            hale();
            await walker.fight('Iban disciple');
            await walker.take(Item.brokenStaff);
            await put(2457, 3311);
            expect(heard(await walker.talk('Dark mage', ['Okay then.']))).toContain("Oops! I'm a bit short.");
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: 200_000 });
            expect(heard(await walker.talk('Dark mage', ['Okay then.'], 'Talk-to', 5))).toContain('You be careful with that thing!');
            expect([Item.staff, Item.brokenStaff, 'rs:coins'].map(key => walker.count(key))).toEqual([1, 0, 0]);
            expect([isDone(walker.me), notesOf(walker.me).grid]).toEqual([true, [1, 1, 1]]);
        },
        PLAY,
    );
});
