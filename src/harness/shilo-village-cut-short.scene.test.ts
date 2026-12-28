import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { SWAMP_GAS } from '@plugins/npcs/shilo-village/green-mist';
import { SHILO_VILLAGE_JOURNAL } from '@plugins/quests/shilo-village/journal';
import { TOMB } from '@plugins/quests/shilo-village/queen';
import { Item, QUEST_ID, Stage, isDone, notesOf, stageOf } from '@plugins/quests/shilo-village/stages';
import { SMOKE_SOUND } from '@plugins/random-events/core/smoke';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { SentToPlayer } from './util/sent';
import { stepsAsideAsHeld } from './util/steps-aside';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Shilo Village otherwise than it is meant: every obstacle slipped on, what is lost or thrown away, the tomb without the beads, a death between two of
 * Nazastarool's forms, and gone from the world on the water. At every stage: can they go on? The page: plans/server/review/quest-shilo-village.md.
 */
describe('Shilo Village, cut short', () => {
    const PLAY = 900_000;
    const PUFF = SMOKE_SOUND.comes.replace('rs:sound/', '');
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let hero: Fighter;
    let channel: PlayerChannel;
    let lines: string[];
    let sent: SentToPlayer;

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
        return lines.slice(before);
    };
    const timesHeard = (sound: string): number => sent.sounds.filter(({ id }) => id === soundId(`rs:sound/${sound}`)).length;
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    const hale = (): void => walker.me.skills.setLevel('hitpoints', 2000);
    const inQuest = (stage: number | 'complete', metadata = {}): void =>
        questAt(walker.me, QUEST_ID, stage, { readTattered: true, readCrumpled: true, copiedDolmen: true, foundLock: true, ...metadata });
    /** Tries an obstacle from the same tile until they slip on it, and says how that is told and how much it hurt. */
    const slips = async (from: [number, number], act: () => Promise<unknown>, line: string): Promise<{ told: string[]; hurt: number }> => {
        for (let tries = 0; tries < 60; tries++) {
            // Again at each try: what is above their own level wears off
            walker.me.skills.setLevel('agility', 32);
            hale();
            await put(...from);
            const before = hitpointsOf(walker.me);
            const told = await since(act);
            if (told.includes(line)) {
                return { told, hurt: before - hitpointsOf(walker.me) };
            }
        }
        throw new Error(`Never "${line}"`);
    };
    const DOLMEN = { near: { x: 2892, y: 9487 } };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 506, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2920, y: 2998 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, prayer: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.placeSecondPlayer({ at: { x: 2897, y: 9378 }, skills: { hitpoints: 99, crafting: 99 } });
        const begun = await scene.begin();
        ({ time } = begun);
        channel = begun.player;
        walker = new Walker(scene, channel, time);
        hero = new Fighter(scene, time, begun.second!);
        questAt(walker.me, 'rs:druidic_ritual', 'complete');
        questAt(walker.me, 'rs:jungle_potion', 'complete');
        lines = told(walker.me);
        walker.me.skills.setLevel('crafting', 500);
        sent = new SentToPlayer(walker.me, scene.world);
        hale();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        "says nothing of the mound to who has not been told, and fills another's hole in before them",
        async () => {
            const near = { near: { x: 2921, y: 2999 } };
            expect(heard(await walker.use('Mound of earth', 'Search', near))).toContain('It just looks like some bumpy ground.');
            carries(Item.spade);
            expect(heard(await walker.useOn(Item.spade, 'Mound of earth', 'object', near))).toContain('You decide to give up.');
            inQuest(Stage.ropedMound);
            await walker.use('Mound of earth', 'Look-at', near);
            expect(heard(await walker.useOn(Item.spade, 'Fissure', 'object', near))).toContain('You have already excavated this area.');
            expect(timesHeard('digspade')).toBe(1);
            inQuest(Stage.started, { readTattered: false });
            expect(await since(() => walker.use('Fissure', 'Search', near))).toEqual(['Some earth falls down and fills in the fissure.']);
            expect(await walker.seen('Fissure', 'object')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'is thrown into the lake from either ledge, has the ceiling come down, sticks in the crawl, and falls off the handholds',
        async () => {
            inQuest(Stage.leftAhZaRhoon);
            const follows = (near: { x: number; y: number }) => (): Promise<string[]> =>
                walker.use('Waterfall rocks', 'Search', { near, choices: ["Yes, I'll follow the path."], quiet: 14 });
            for (const [from, near, ashore] of [
                [[2939, 9348], { x: 2940, y: 9349 }, [2932, 2953, 0]],
                [[2939, 9354], { x: 2940, y: 9353 }, [2932, 2945, 0]],
            ] as const) {
                const fallen = await slips([...from], follows(near), 'You fall!');
                expect(stands()).toEqual([...ashore]);
                // 30 % and one of 99, and two
                expect(fallen.hurt).toBeGreaterThanOrEqual(32);
            }

            carries();
            const boxes: string[] = [];
            const MOVES = "Yes, I'll carefully move the rocks to see what's behind them.";
            walker.me.skills.setLevel('agility', 1);
            for (let tries = 0; tries < 60 && !heard(boxes).includes('the ceiling starts to cave in.'); tries++) {
                carries();
                hale();
                await put(2886, 9317);
                boxes.push(...(await walker.use('Loose rocks', 'Search', { choices: [MOVES] })));
            }
            expect(walker.count(Item.tattered)).toBe(0);

            const crawls = (): Promise<string[]> =>
                walker.use('Well stacked rocks', 'Search', { choices: ['Yes please, I can think of nothing nicer!'], quiet: 10 });
            const stuck = await slips([2762, 2989], crawls, 'You manage to get yourself stuck.');
            expect([stuck.hurt, ...stands()]).toEqual([3, 2762, 2989, 0]);
            const fell = await slips([2764, 9376], () => walker.use('Climbing rocks', 'Climb', { quiet: 8 }), 'You fall!');
            expect(fell.hurt).toBeGreaterThanOrEqual(1);
            expect(stands()).toEqual([2764, 9376, 0]);
        },
        PLAY,
    );

    it(
        'spoils the table, and is told so ever after',
        async () => {
            inQuest(Stage.inAhZaRhoon, { usedTable: false });
            walker.me.skills.setLevel('crafting', 1);
            hale();
            await put(2897, 9378);
            for (let tries = 0; tries < 40 && !notesOf(walker.me).usedTable; tries++) {
                await walker.use('Smashed table', 'Craft', { choices: ['A pole vault'] });
            }
            expect(heard(await walker.use('Smashed table', 'Craft'))).toContain("There isn't enough wood left in this table");
            walker.me.skills.setLevel('crafting', 500);
        },
        PLAY,
    );

    it(
        'meets Rashiliyia without the beads, once in two hundred ticks, and is let through no gate',
        async () => {
            inQuest(Stage.unlockedHill);
            carries();
            hale();
            await put(2929, 9519);
            const GATE = { near: { x: 2929, y: 9516 } };
            const before = hitpointsOf(walker.me);
            const met = await since(() => walker.use('Ancient metal gate', 'Open', { ...GATE, quiet: 25 }));
            expect(met.slice(0, 2)).toEqual(['Rashiliyia appears!', 'You feel invisible hands starting to choke you...']);
            expect(hitpointsOf(walker.me)).toBeLessThan(before);
            expect(stands()[1]).toBeGreaterThan(9516);
            expect(await walker.seen('Rashiliyia', 'npc')).toBeUndefined();
            expect(await since(() => walker.use('Ancient metal gate', 'Open', GATE))).toEqual([]);
        },
        PLAY,
    );

    it(
        'is kept in by the hill with its key in the pack, and let out without one',
        async () => {
            inQuest(Stage.unlockedHill);
            carries(Item.key);
            hale();
            await put(2929, 9526);
            const EXIT = { near: { x: 2929, y: 9527 }, quiet: 10 };
            expect(await since(() => walker.use('Tomb exit', 'Open', EXIT))).toContain('The door seems to be locked!');
            expect(stands()).toEqual([2929, 9526, 0]);
            const out = await since(() => walker.useOn(Item.key, 'Tomb exit', 'object', EXIT));
            expect(out).toContain('You get a sense that something seems incomplete.');
            expect(timesHeard('scrape')).toBe(1);
            expect(stands()).toEqual([2916, 3093, 0]);
            carries();
            await put(2929, 9525);
            expect(heard(await walker.use('Tomb exit', 'Open', EXIT))).toContain('revealing the bright daylight.');
            expect(stands()).toEqual([2916, 3093, 0]);

            // Once she may come again: whoever is out before she is done hears no more of her
            await time.advance(200);
            carries(Item.key);
            hale();
            await put(2929, 9526);
            const [struck, puffs] = [timesHeard('ghost_attack'), timesHeard(PUFF)];
            expect(await since(() => walker.useOn(Item.key, 'Tomb exit', 'object', EXIT))).toContain('Rashiliyia appears!');
            await time.advance(12);
            expect(stands()).toEqual([2916, 3093, 0]);
            // Her first blow may fall while they are still inside, her second not
            expect(timesHeard('ghost_attack') - struck).toBeLessThanOrEqual(1);
            expect(timesHeard(PUFF)).toBe(puffs);
        },
        PLAY,
    );

    it(
        'grasps at coins that are none, and has the dead come',
        async () => {
            inQuest(Stage.unlockedTomb);
            carries();
            hale();
            await put(2916, 9503);
            const grasped = await since(() => walker.take(Item.falseCoins, 6).catch(() => undefined));
            expect(grasped).toContain('The coins turn to dust in your hands.');
            expect(walker.count(Item.falseCoins)).toBe(0);
            await time.advance(8);
            expect((await channel.look(6)).entities.filter(({ name }) => name === 'Undead One').length).toBeGreaterThan(0);
        },
        PLAY,
    );

    it(
        'has beaten once for all whom they beat before they died, and meets the next of the three when they come back',
        async () => {
            inQuest(Stage.unlockedTomb, { beaten: [1] });
            carries('rs:rune_scimitar');
            hale();
            await put(2892, 9485);
            await walker.item('rs:rune_scimitar', 'Wield');
            await walker.use('Tomb dolmen', 'Search', { ...DOLMEN, quiet: 12 });
            expect(lines).toContain('Nazastarool: Quake in fear, for I am reborn!');
            walker.me.skills.setLevel('hitpoints', 1);
            await time.advance(60);
            expect(walker.at.y).toBeLessThan(4000);
            expect(notesOf(walker.me).beaten).toEqual([1]);

            // He stands there yet, for his five minutes
            carries('rs:rune_scimitar', Item.beads);
            hale();
            await put(2892, 9485);
            await walker.item('rs:rune_scimitar', 'Wield');
            await walker.item(Item.beads, 'Wear');
            expect(await since(() => walker.use('Tomb dolmen', 'Search', DOLMEN))).toContain('The dolmen remains silent.');
            await walker.fight('Nazastarool');
            await walker.outcome([], 8);
            expect(notesOf(walker.me).beaten).toEqual([1, 2]);
            await walker.fight('Nazastarool');
            await walker.outcome([], 8);
            expect(notesOf(walker.me).beaten).toEqual([1, 2, 3]);
        },
        PLAY,
    );

    it(
        'has the remains off the dolmen who searches it, loses her who drops them, and must wake Nazastarool again',
        async () => {
            inQuest(Stage.unlockedTomb, { beaten: [1, 2, 3] });
            // Rashiliyia would close every box in anger
            carries(Item.beads);
            hale();
            await put(2892, 9485);
            await walker.item(Item.beads, 'Wear');
            expect(heard(await walker.use('Tomb dolmen', 'Search', DOLMEN))).toContain('And find the mumified remains');
            expect([walker.count(Item.remains), stageOf(walker.me)]).toEqual([1, Stage.hasRemains]);
            expect(await since(() => walker.use('Tomb dolmen', 'Search', DOLMEN))).toContain('You find nothing new on the dolmen.');

            await walker.item(Item.remains, 'Drop');
            const gone = heard(await walker.outcome(['Yes, I am sure.'], 10));
            expect(gone).toContain('I have plans and people to execute!');
            expect(gone).toContain('The figure turns and soars away');
            expect(walker.count(Item.remains)).toBe(0);
            await time.advance(6);
            const DARES = `Nazastarool: Who dares disturb Rashiliyia's rest?`;
            expect(await since(() => walker.use('Tomb dolmen', 'Search', { ...DOLMEN, quiet: 12 }))).toContain(DARES);
        },
        PLAY,
    );

    it(
        'has her remains at the feet with a full pack, and takes them up from there without another fight',
        async () => {
            // Whoever is struck all the while stands there until the remains have gone again: Nazastarool was woken in the part before
            scene.world.npcList.forEach(
                npc => npc && /^rs:(nazastarool|undead_one)/.test(npc.key) && areaContains(TOMB, npc.position) && npc.despawn(),
            );
            inQuest(Stage.unlockedTomb, { beaten: [1, 2, 3] });
            carries(Item.beads);
            hale();
            await put(2892, 9485);
            await walker.item(Item.beads, 'Wear');
            // Worn before the pack is emptied
            await walker.step(2);
            expect(walker.me.equipment.has(Item.beads)).toBe(true);
            fillPack(walker.me);
            await walker.use('Tomb dolmen', 'Search', DOLMEN);
            expect([walker.count(Item.remains), atFeet(walker.me, Item.remains), stageOf(walker.me)]).toEqual([0, 1, Stage.unlockedTomb]);
            expect(notesOf(walker.me).beaten).toEqual([1, 2, 3]);
            expect(await since(() => walker.use('Tomb dolmen', 'Search', DOLMEN))).toContain('You find nothing new on the dolmen.');
            expect(atFeet(walker.me, Item.remains)).toBe(1);
            walker.me.inventory.clear();
            await walker.take(Item.remains);
            await walker.outcome();
            expect([walker.count(Item.remains), stageOf(walker.me)]).toEqual([1, Stage.hasRemains]);
        },
        PLAY,
    );

    it(
        'throws away what crumbles, breaks and blows off, and finds it again',
        async () => {
            inQuest(Stage.inSonsTomb);
            carries(Item.pommel, Item.notes, Item.crystal, Item.tattered, Item.plaque, Item.beads);
            hale();
            await put(2766, 9366);
            for (const [thing, choice] of [
                [Item.pommel],
                [Item.notes],
                [Item.crystal, 'Yes I am sure.'],
                [Item.tattered, "Yes, I'm quite sure."],
                [Item.plaque, "Yes, I'm quite sure."],
                [Item.beads, "Yes, I'm sure."],
            ]) {
                await walker.item(thing, 'Drop');
                await walker.outcome(choice ? [choice] : []);
                expect([thing, walker.count(thing)]).toEqual([thing, 0]);
            }
            expect((await channel.look(4)).groundItems).toEqual([]);
            // The scraps are used up: new notes cost papyrus, and ask for charcoal
            expect(heard(await walker.use('Tomb dolmen', 'Search'))).toContain("You'll need some papyrus and charcoal");
            expect([walker.count(Item.pommel), walker.count(Item.crystal)]).toEqual([1, 1]);
            walker.me.giveItem({ itemId: gameId(Item.papyrus), amount: 1 });
            walker.me.giveItem({ itemId: gameId(Item.charcoal), amount: 1 });
            await walker.use('Tomb dolmen', 'Search', { choices: ["Yes, I'll make some notes."] });
            expect([Item.notes, Item.papyrus, Item.charcoal].map(key => walker.count(key))).toEqual([1, 0, 1]);
        },
        PLAY,
    );

    it(
        'has at the feet what the pack does not hold',
        async () => {
            inQuest(Stage.inAhZaRhoon);
            carries();
            hale();
            fillPack(walker.me);
            await put(2938, 9286);
            await walker.use('Old sacks', 'Search');
            expect(walker.count(Item.crumpled)).toBe(0);
            expect(atFeet(walker.me, Item.crumpled)).toBe(1);
        },
        PLAY,
    );

    it(
        'chokes in the mist that a fallen zombie leaves, four times, and nowhere further than a tile off',
        async () => {
            inQuest('complete');
            carries('rs:rune_scimitar');
            hale();
            await put(2872, 2954);
            await walker.item('rs:rune_scimitar', 'Wield');
            walker.me.skills.setLevel('strength', 900);
            walker.me.skills.setLevel('attack', 900);
            const before = lines.length;
            const mists = (): typeof sent.graphics => sent.graphics.filter(({ id, height }) => id === 184 && height === 124);
            const earlier = mists().length;
            const placed = jest.spyOn(walker.me.outgoingPackets, 'playSoundAtPosition');
            await walker.fight(504);
            const { x, y } = walker.at;
            await time.advance(22);
            const risen = mists().slice(earlier);
            // Of the zombie beside them: others may fall to nobody here
            expect(risen).toHaveLength(4);
            expect(risen.map(({ tick }) => tick - risen[0].tick)).toEqual([0, 4, 8, 12]);
            expect(Math.max(Math.abs(risen[0].x - x), Math.abs(risen[0].y - y))).toBeLessThanOrEqual(1);
            const heardThere = placed.mock.calls.filter(([, atX, atY]) => atX === risen[0].x && atY === risen[0].y);
            placed.mockRestore();
            // Once each time, and as far as ten tiles off
            expect(heardThere.map(([id, , , plays, radius]) => [id, plays, radius])).toEqual(Array(4).fill([soundId(SWAMP_GAS), 1, 10]));
            expect(lines.slice(before)).toContain('A green thick mist rises from the ground and starts choking you.');
        },
        PLAY,
    );

    it(
        'is ashore who leaves the world on the raft, and has left the temple',
        async () => {
            const { player } = hero;
            questAt(player, QUEST_ID, Stage.inAhZaRhoon);
            player.skills.setLevel('crafting', 500);
            player.skills.setLevel('hitpoints', 2000);
            const said = told(player);
            player.teleport(new Position(2897, 9378, 0));
            await time.advance(2);
            await hero.clicks('Craft', ({ type, id }: EntityView) => type === 'object' && id === 2226);
            await hero.talksUntil(() => said.includes('You push off!'), ['A crude raft']);
            await time.advance(3);
            await hero.isTakenOut();
            await hero.comesBack();
            const back = hero.player;
            expect([back.position.x, back.position.y, back.position.level]).toEqual([2931, 2953, 0]);
            expect(stageOf(back)).toBe(Stage.leftAhZaRhoon);
            expect(hero.stands().held).toBe(false);
        },
        PLAY,
    );

    it(
        'is spoken to by Zadimus and by Rashiliyia, going free or laid to rest, though they have taken a step meanwhile',
        async () => {
            // Nobody strikes here, who would shut their boxes
            inQuest(Stage.leftAhZaRhoon);
            carries(Item.zadimus);
            hale();
            await put(2809, 3086);
            stepsAsideAsHeld(walker.me);
            await walker.item(Item.zadimus, 'Bury');
            expect(heard(await walker.outcome())).toContain('Let me rest in a sacred place');

            inQuest(Stage.hasRemains);
            carries(Item.remains);
            stepsAsideAsHeld(walker.me);
            await walker.item(Item.remains, 'Drop');
            expect(heard(await walker.outcome(['Yes, I am sure.'], 10))).toContain('I have plans and people to execute!');
            expect(walker.count(Item.remains)).toBe(0);

            inQuest(Stage.hasRemains);
            carries(Item.remains);
            await put(2766, 9367);
            stepsAsideAsHeld(walker.me);
            const freed = heard(await walker.useOn(Item.remains, 'Tomb dolmen', 'object', { quiet: 8 }));
            expect(freed).toContain('You have my gratitude for releasing my spirit.');
            expect([isDone(walker.me), walker.count(Item.remains)]).toEqual([true, 0]);
            await walker.closeScreen();
            // Hers as she goes free, and her undead ones' before: all of it on the ground
            const smoke = sent.graphics.filter(({ id }) => id === 86).map(({ height }) => height);
            expect(smoke.length).toBeGreaterThan(2);
            expect(new Set(smoke)).toEqual(new Set([5]));
        },
        PLAY,
    );

    it(
        'opens the journal at every stage',
        async () => {
            const pages = Object.entries(SHILO_VILLAGE_JOURNAL);
            expect(pages).toHaveLength(Object.keys(Stage).length + 1);
            for (const [stage, page] of pages) {
                const text = (await (typeof page === 'function' ? page(walker.me) : page)) ?? '';
                expect([stage, text.length > 100, text.includes('undefined')]).toEqual([stage, true, false]);
            }
        },
        PLAY,
    );
});
