import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { EXAMS } from '@plugins/quests/digsite-quest/exams';
import { Stage, isDone, stageOf, stateOf } from '@plugins/quests/digsite-quest/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Digsite Quest on foot and by the client: the letter to Varrock and back, an exam failed for want of the students, their three lost things, the digs,
 * the talisman, the two shafts, the chemicals, the bang, the altar and the expert. What must be so:
 * plans/server/review/quest-digsite-quest.md, whose numbers the tests name.
 */
describe('Digsite Quest', () => {
    const PLAY = 2_400_000;
    const WITH_EXAMINER = [3361, 3342] as const;
    const WITH_EXPERT = [3354, 3335] as const;
    const WITH_CURATOR = [3257, 3448] as const;
    const TRAINING = { x: 3354, y: 3398 };
    const LEVEL_1 = { x: 3369, y: 3408 };
    const LEVEL_2 = { x: 3352, y: 3427 };
    const LEVEL_3 = { x: 3354, y: 3408 };
    const BUSH = { x: 3357, y: 3372 };
    const RIVER = { x: 3376, y: 3372 };
    const TRAY = { x: 3367, y: 3387 };
    const CHEST = { x: 3374, y: 3378 };
    const BARREL = { x: 3364, y: 3378 };
    const JAR_CUPBOARD = { x: 3354, y: 3332 };
    const ROCK_CHEST = { x: 3367, y: 3338 };
    const PICK_CUPBOARD = { x: 3355, y: 3337 };
    const SOUTH_WINCH = { x: 3352, y: 3417 };
    const NORTH_WINCH = { x: 3370, y: 3428 };
    const SOUTH_ROPE = { x: 3369, y: 9826 };
    const NORTH_ROPE = { x: 3352, y: 9816 };
    const BRICKS = { x: 3378, y: 9824 };
    const TABLET_AT = { x: 3373, y: 9746 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const lines = (): string[] => journal.filter(({ what }) => what === 'line').map(({ detail }) => String(detail));
    const linesOf = async (act: () => Promise<unknown>): Promise<string[]> => {
        journal.splice(0);
        await act();
        return lines();
    };
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Digsite Quest');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const gives = (key: string, amount = 1): void => {
        for (let n = 0; n < amount; n++) {
            walker.me.giveItem({ itemId: gameId(key), amount: 1 });
        }
    };
    /** All they have of each: a workman's pocket or a dig may have had another in it. */
    const sheds = (...keys: string[]): void => {
        for (const key of keys) {
            while (walker.count(key)) {
                walker.me.removeFirstItem(key);
            }
        }
    };
    const near = ({ x, y }: { x: number; y: number }, within = 2) => walker.go(x, y, within);
    /** The nearest of the three kinds of student, gone up to first: they stroll, and the client shows nobody further off than fifteen tiles. */
    const asks = async (student: 615 | 616 | 617): Promise<string> => {
        const away = ({ position: { x, y } }: Npc) => Math.max(Math.abs(x - walker.at.x), Math.abs(y - walker.at.y));
        const [nearest] = scene.world.npcList
            .filter((npc): npc is Npc => !!npc?.exists && npc.id === student && npc.position.level === walker.at.level)
            .sort((one, other) => away(one) - away(other));
        await near(nearest.position, 4);
        return said(await walker.talk(student));
    };
    /** How long after the first line the second came. */
    const between = (one: string, other: RegExp): number => {
        const first = journal.find(({ what, detail }) => what === 'line' && detail === one)!;
        const second = journal.find(({ what, detail, tick }) => what === 'line' && other.test(String(detail)) && tick > first.tick)!;
        return second.tick - first.tick;
    };
    const digs = async (at: { x: number; y: number }, tool = 'rs:trowel'): Promise<string[]> => {
        await near(at, 1);
        return linesOf(() => walker.useOn(tool, 'Soil', 'object', { near: at }));
    };
    const rightOnes = (exam: number): string[] => EXAMS[exam].questions.map(({ right }) => right);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 118, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3361, y: 3349 },
            skills: { hitpoints: 99, attack: 99, strength: 99, defence: 99, thieving: 99, agility: 10, herblore: 10 },
            settings: { runEnabled: true },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            inventory: ['rs:cup_of_tea', 'rs:opal', 'rs:vial', 'rs:tinderbox', 'rs:pestle_and_mortar'].map(gameId),
        } as Parameters<Scene['placePlayer']>[0]);
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with a letter for the curator, had again when it is lost, and stamped (1, 2)',
        async () => {
            expect(await page()).toContain('I can start this quest by speaking to the Examiner');
            await walker.go(...WITH_EXAMINER, 2);
            expect(said(await walker.talk('Examiner', ['Interesting...']))).toContain('the world below.');
            expect([stage(), walker.count('rs:unstamped_letter')]).toEqual([Stage.notStarted, 0]);
            await walker.talk('Examiner', ['Can I take an exam?']);
            expect([stage(), walker.count('rs:unstamped_letter')]).toEqual([Stage.needsStamp, 1]);
            const lost = 'I have lost the letter you gave me.';
            expect(said(await walker.talk('Examiner', [lost]))).toContain('You have it with you!');
            sheds('rs:unstamped_letter');
            expect(said(await walker.talk('Examiner', [lost]))).toContain('That was foolish.');

            await walker.go(...WITH_CURATOR, 3);
            const news = 'Have you any interesting news?';
            expect(said(await walker.talk('Curator', [news]))).toContain('There you go, good luck student...');
            expect(['rs:unstamped_letter', 'rs:sealed_letter'].map(key => walker.count(key))).toEqual([0, 1]);
            expect(said(await walker.talk('Curator', [news]))).toContain('I see you still have that letter I stamped for you.');
            sheds('rs:sealed_letter');
            expect(said(await walker.talk('Curator', [news]))).toContain('Yes, I saw you drop it');
            expect(walker.count('rs:sealed_letter')).toBe(1);
        },
        PLAY,
    );

    it(
        'sits the first exam with nobody asked, and has no right answer to choose (3, 4, 5)',
        async () => {
            await walker.go(...WITH_EXAMINER, 2);
            const wrong = EXAMS[Stage.firstExam].questions.map(({ instead }) => instead);
            const heard = said(await walker.talk('Examiner', wrong));
            expect(heard).toContain('none correct at all!');
            rightOnes(Stage.firstExam).forEach(right => expect(heard).not.toContain(right));
            expect([stage(), walker.count('rs:sealed_letter'), walker.count('rs:trowel')]).toEqual([Stage.firstExam, 0, 0]);
        },
        PLAY,
    );

    it(
        'is sent for a skull, a teddy and a cup, and finds each where it is (6)',
        async () => {
            await near({ x: 3359, y: 3401 }, 4);
            expect(await asks(615)).toContain('Like an animal skull!');
            expect(await asks(616)).toContain('working near the tents');
            expect(await asks(617)).toContain('He was my lucky mascot.');
            expect([...stateOf(walker.me).asked].sort()).toEqual(['green', 'orange', 'purple']);
            expect(await asks(615)).toContain('looking through some pockets?');

            for (let tries = 0; tries < 60 && !walker.count('rs:animal_skull'); tries++) {
                await walker.useNpc('Digsite workman', 'Steal-from');
                sheds('rs:spade', 'rs:bucket');
            }
            expect(walker.count('rs:animal_skull')).toBe(1);
            expect(await asks(615)).toContain('The study of the earth, its contents and history.');
            expect([walker.count('rs:animal_skull'), stateOf(walker.me).told]).toEqual([0, ['green']]);

            await near(BUSH);
            expect(said(await walker.use('Bush', 'Search', { near: BUSH }))).toContain('You find... something');
            expect(walker.count('rs:teddy')).toBe(1);
            expect(await linesOf(() => walker.use('Bush', 'Search', { near: BUSH }))).toEqual([
                'You search the bush...You find nothing of interest.',
            ]);
        },
        PLAY,
    );

    it(
        'pans the river for a cup of tea, in four ticks, till the cup comes up (8, 9)',
        async () => {
            await walker.take('rs:panning_tray');
            await near(RIVER);
            const stopped = said(await walker.use('Panning point', 'Pan', { near: RIVER, choices: ['So how do I become invited then?'] }));
            expect(stopped).toContain(`Hey! You can't pan yet!`);
            expect(stopped).toContain(`You're free to pan all you want.`);
            expect([stateOf(walker.me).hadTea, walker.count('rs:cup_of_tea')]).toEqual([true, 0]);

            journal.splice(0);
            expect(said(await walker.use('Panning point', 'Pan', { near: RIVER }))).toContain('You lift the full tray from the water.');
            const [pans] = ticksOf(journal, 'gesture', 4593);
            expect(ticksOf(journal, 'sound', 2377)).toEqual([pans]);
            expect(ticksOf(journal, 'experience', 'fishing')).toEqual([pans + 4]);
            expect(said(await walker.use('Panning point', 'Pan', { near: RIVER }))).toContain('perhaps I should search it first.');
            await walker.item('rs:panning_tray:679', 'Search');
            await walker.outcome();
            for (let tries = 0; tries < 90 && !walker.count('rs:special_cup'); tries++) {
                await walker.use('Panning point', 'Pan', { near: RIVER });
                await walker.item('rs:panning_tray:679', 'Search');
                await walker.outcome();
                sheds('rs:uncut_jade', 'rs:uncut_opal', 'rs:oyster');
            }
            expect(walker.count('rs:special_cup')).toBe(1);
        },
        PLAY,
    );

    it(
        'passes the first exam with what the three have told, and digs with the trowel, a find six ticks on (4, 5, 10)',
        async () => {
            await near({ x: 3359, y: 3405 }, 4);
            expect(await asks(616)).toContain('All that have passed the appropriate Earth Sciences exams.');
            expect(await asks(617)).toContain('Leather gloves and boots to be worn at all times');
            expect(await page()).toContain('I should talk to the Examiner to take my first exam.');
            await walker.go(...WITH_EXAMINER, 2);
            const passed = said(await walker.talk('Examiner', ['Yes, I certainly am.', ...rightOnes(Stage.firstExam)]));
            expect(passed).toContain('You have now passed the Earth Sciences level 1 general exam.');
            expect([stage(), walker.count('rs:trowel'), walker.count('rs:level_1_certificate')]).toEqual([Stage.secondExam, 1, 1]);
            await walker.item('rs:level_1_certificate', 'Look-at');
            await walker.window();
            expect((await player.look(0)).interfaces.screen).toBe(440);
            expect(said(await walker.screen())).toContain(walker.me.displayName);
            await player.screenshot('.harness/digsite-quest-certificate.png');
            await walker.closeScreen();

            journal.splice(0);
            await digs(TRAINING);
            expect(between('You dig through the earth...', /^You find/)).toBe(6);
            expect(ticksOf(journal, 'gesture', 2272)).toHaveLength(1);

            // No gloves, no boots; then with them
            await near(LEVEL_1, 1);
            expect(said(await walker.useOn('rs:trowel', 'Soil', 'object', { near: LEVEL_1 }))).toContain('where are your leather gloves?');
            gives('rs:leather_gloves');
            await walker.item('rs:leather_gloves', 'Wear');
            await walker.step(2);
            expect(said(await walker.useOn('rs:trowel', 'Soil', 'object', { near: LEVEL_1 }))).toContain('No leather boots: no digging!');
            gives('rs:leather_boots');
            await walker.item('rs:leather_boots', 'Wear');
            await walker.step(2);
            expect((await digs(LEVEL_1)).at(-1)).toMatch(/^You find/);
            await near(LEVEL_2, 1);
            expect(said(await walker.useOn('rs:trowel', 'Soil', 'object', { near: LEVEL_2 }))).toContain(`haven't passed the level 2`);
        },
        PLAY,
    );

    it(
        'passes the second and the third, for an opal, and digs with the rock pick and at level 3 (5, 7, 10, 12)',
        async () => {
            const asksAll = async (): Promise<void> => {
                await near({ x: 3360, y: 3407 }, 4);
                for (const student of [615, 616, 617]) {
                    await walker.talk(student);
                }
            };
            await asksAll();
            await walker.go(...WITH_EXAMINER, 2);
            await walker.talk('Examiner', ['I am ready for the next exam.', ...rightOnes(Stage.secondExam)]);
            expect([stage(), walker.count('rs:level_2_certificate')]).toEqual([Stage.thirdExam, 1]);

            // The chest with the rock: the hand and a cupboard's sound, and the rock a tick later (OSRS 3231, t4985)
            await near(ROCK_CHEST);
            journal.splice(0);
            expect(said(await walker.use(2380, 'Open', { near: ROCK_CHEST }))).toContain('You find a rock sample.');
            const [opened] = ticksOf(journal, 'gesture', 536);
            expect([ticksOf(journal, 'sound', 58), ticksOf(journal, 'opens', 249)]).toEqual([[opened], [opened + 1]]);
            sheds('rs:cracked_sample');

            await near(PICK_CUPBOARD);
            expect(await linesOf(() => walker.use('Cupboard', 'Open', { near: PICK_CUPBOARD }))).toEqual(['You open the cupboard.']);
            expect(said(await walker.use('Cupboard', 'Search', { near: PICK_CUPBOARD }))).toContain('You find a rock pick.');
            expect((await digs(LEVEL_2, 'rs:rock_pick')).at(-1)).toMatch(/^You find/);
            expect(ticksOf(journal, 'gesture', 4592)).toHaveLength(1);

            await asksAll();
            expect(stateOf(walker.me).told).toEqual(expect.not.arrayContaining(['purple']));
            // The digs may have turned up another
            const opals = walker.count('rs:opal');
            expect(await asks(617)).toContain('This will look beautiful set in my necklace.');
            expect(walker.count('rs:opal')).toBe(opals - 1);
            await walker.go(...WITH_EXAMINER, 2);
            await walker.talk('Examiner', ['I am ready for the last exam...', ...rightOnes(Stage.thirdExam)]);
            expect([stage(), walker.count('rs:level_3_certificate')]).toEqual([Stage.needsFind, 1]);

            await near(TRAY);
            const asked = await walker.use('Specimen tray', 'Search', { near: TRAY, choices: ['I am searching this tray.'] });
            expect(said(asked)).toContain(`Well where's your specimen jar?`);
            await near(JAR_CUPBOARD);
            await walker.use('Cupboard', 'Open', { near: JAR_CUPBOARD });
            expect(said(await walker.use('Cupboard', 'Search', { near: JAR_CUPBOARD }))).toContain('You find a specimen jar.');

            sheds('rs:specimen_brush');
            await near(LEVEL_3, 1);
            const refused = await walker.useOn('rs:trowel', 'Soil', 'object', { near: LEVEL_3 });
            expect(said(refused)).toContain('unless you have a specimen brush with you.');
            gives('rs:specimen_brush');
            for (let tries = 0; tries < 120 && !walker.count('rs:ancient_talisman'); tries++) {
                await walker.useOn('rs:trowel', 'Soil', 'object', { near: LEVEL_3 });
                if (!walker.count('rs:ancient_talisman')) {
                    const kept = ['trowel', 'rock_pick', 'specimen_jar', 'specimen_brush', 'vial', 'tinderbox', 'pestle_and_mortar'];
                    walker.me.inventory.items.forEach((held, slot) => {
                        const isKept =
                            held && [...kept.map(key => `rs:${key}`), 'rs:level_3_certificate'].some(key => gameId(key) === held.itemId);
                        if (held && !isKept) {
                            walker.me.removeItem(slot);
                        }
                    });
                }
            }
            expect(walker.count('rs:ancient_talisman')).toBe(1);
            // The dig may have brought a level too, whose line comes after
            const last = lines().filter(line => !line.startsWith('Congratulations'));
            expect(last.at(-1)).toBe('You carefully clean your find with the specimen brush.');
        },
        PLAY,
    );

    it(
        'shows the talisman, gives the letter to a workman, and goes down both shafts on ropes (13, 14, 15, 16)',
        async () => {
            await near(SOUTH_WINCH);
            const away = await walker.use('Winch', 'Operate', { near: SOUTH_WINCH });
            expect(said(away)).toContain('Until then, get lost!');

            await walker.go(...WITH_EXPERT, 2);
            const zaros = said(await walker.useOn('rs:ancient_talisman', 'Archaeological expert', 'npc'));
            expect(zaros).toContain('I will allow you to use the private dig shafts.');
            expect(['rs:ancient_talisman', 'rs:invitation_letter'].map(key => walker.count(key))).toEqual([0, 1]);

            await near(SOUTH_WINCH);
            expect(said(await walker.useOn('rs:invitation_letter', 'Digsite workman', 'npc'))).toContain(
                `I'll hang onto this scroll, shall I?`,
            );
            expect([stage(), walker.count('rs:invitation_letter')]).toEqual([Stage.mayGoDown, 0]);

            expect(said(await walker.use('Winch', 'Operate', { near: SOUTH_WINCH }))).toContain('I think I could fit down here.');
            gives('rs:rope', 2);
            // A workman's pocket may have had another in it
            const ropes = walker.count('rs:rope');
            await walker.useOn('rs:rope', 'Winch', 'object', { near: SOUTH_WINCH });
            expect(walker.count('rs:rope')).toBe(ropes - 1);
            await linesOf(() => walker.use('Winch', 'Operate', { near: SOUTH_WINCH }));
            expect(between('You try to climb down the rope.', /^You find yourself in a cavern/)).toBe(3);
            expect([walker.at.x, walker.at.y]).toEqual([3369, 9827]);

            await near({ x: BRICKS.x, y: BRICKS.y + 1 }, 2);
            expect(said(await walker.use('Brick', 'Search', { near: BRICKS }))).toContain(`there's a room past these bricks.`);
            await walker.take('rs:arcenia_root');
            await near(SOUTH_ROPE);
            await walker.use('Rope', 'Climb-up', { near: SOUTH_ROPE });
            expect([walker.at.x, walker.at.y]).toEqual([3354, 3417]);

            await near(NORTH_WINCH);
            await walker.useOn('rs:rope', 'Winch', 'object', { near: NORTH_WINCH });
            await walker.use('Winch', 'Operate', { near: NORTH_WINCH });
            expect([walker.at.x, walker.at.y]).toEqual([3353, 9818]);
            const rocks = 'How could I move a large pile of rocks?';
            expect(said(await walker.talk('Doug Deeping', [rocks]))).toContain('Doug hands you a key.');
            expect(said(await walker.talk('Doug Deeping', [rocks]))).toContain(`It's ok, I already have one.`);
            expect(walker.count('rs:chest_key:709')).toBe(1);
            await near(NORTH_ROPE);
            await walker.use('Rope', 'Climb-up', { near: NORTH_ROPE });
            expect([walker.at.x, walker.at.y]).toEqual([3370, 3427]);
        },
        PLAY,
    );

    it(
        'has powder, liquid, charcoal and root, and mixes the four (17, 18)',
        async () => {
            await near(CHEST);
            expect(await linesOf(() => walker.use('Chest', 'Open', { near: CHEST }))).toEqual(['The chest is locked.']);
            journal.splice(0);
            await walker.useOn('rs:chest_key:709', 'Chest', 'object', { near: CHEST });
            expect(ticksOf(journal, 'sound', 52)).toHaveLength(1);
            expect(said(await walker.use('Chest', 'Search', { near: CHEST }))).toContain('You find some unusual powder inside...');

            await near(BARREL);
            expect(said(await walker.use('Barrel', 'Open', { near: BARREL }))).toContain('The lid is shut tight');
            expect(said(await walker.useOn('rs:trowel', 'Barrel', 'object', { near: BARREL }))).toContain(`Great! It's opened it.`);
            expect((await walker.seen('Barrel', 'object', { near: BARREL }))!.options.map(each => each.toLowerCase())).not.toContain(
                'open',
            );
            expect(said(await walker.useOn('rs:vial', 'Barrel', 'object', { near: BARREL }))).toContain(
                'You fill the vial with the liquid.',
            );

            for (let tries = 0; tries < 60 && !walker.count('rs:charcoal'); tries++) {
                await walker.use('Specimen tray', 'Search', { near: TRAY });
                sheds('rs:bones', 'rs:iron_dagger', 'rs:broken_arrow', 'rs:broken_glass', 'rs:ceramic_remains', 'rs:cracked_sample');
            }
            expect(between('You sift through the earth in the tray.', /^You find/)).toBe(4);
            await walker.combine('rs:pestle_and_mortar', 'rs:charcoal');
            expect(walker.count('rs:ground_charcoal')).toBe(1);

            await walker.go(...WITH_EXPERT, 2);
            expect(said(await walker.useOn('rs:unidentified_liquid', 'Archaeological expert', 'npc'))).toContain('called nitroglycerin.');
            expect(said(await walker.useOn('rs:chemical_powder', 'Archaeological expert', 'npc'))).toContain('ammonium nitrate.');
            await walker.combine('rs:ammonium_nitrate', 'rs:nitroglycerin');
            await walker.combine('rs:ground_charcoal', 'rs:mixed_chemicals');
            expect(said(await walker.combine('rs:arcenia_root', 'rs:mixed_chemicals:706'))).toContain('Excellent! This looks just right!');
            expect(walker.count('rs:chemical_compound')).toBe(1);
        },
        PLAY,
    );

    it(
        'blows the bricks up, runs from it, and stands in the open cavern (20)',
        async () => {
            await near(SOUTH_WINCH);
            await walker.use('Winch', 'Operate', { near: SOUTH_WINCH });
            await near({ x: BRICKS.x, y: BRICKS.y + 1 }, 2);
            expect(said(await walker.useOn('rs:chemical_compound', 'Brick', 'object', { near: BRICKS }))).toContain('all over the bricks.');
            expect([stage(), walker.count('rs:chemical_compound')]).toEqual([Stage.compoundPoured, 0]);
            const heard = said(await walker.useOn('rs:tinderbox', 'Brick', 'object', { near: BRICKS, quiet: 14 }));
            expect(heard).toContain(`I'd better run!`);
            expect(heard).toContain('Sounds like bones moving or something...');
            expect([stage(), walker.at.x, walker.at.y]).toEqual([Stage.wayIsOpen, 3368, 9767]);
        },
        PLAY,
    );

    it(
        'takes the tablet from the altar to the expert, and is paid (21, 22, 23)',
        async () => {
            await near(TABLET_AT);
            expect(await linesOf(() => walker.use('Stone Tablet', 'Take', { near: TABLET_AT }))).toContain('You pick the stone tablet up.');
            await walker.step(2);
            expect([walker.count('rs:stone_tablet'), await walker.seen('Stone Tablet', 'object')]).toEqual([1, undefined]);
            await walker.item('rs:stone_tablet', 'Read');
            expect(said(await walker.outcome())).toContain('Tremble mortal');
            await near({ x: SOUTH_ROPE.x, y: SOUTH_ROPE.y - 64 });
            await walker.use('Rope', 'Climb-up', { near: { x: SOUTH_ROPE.x, y: SOUTH_ROPE.y - 64 } });
            await walker.go(...WITH_EXPERT, 2);
            const before = walker.me.skills.getLevel('mining');
            const paid = said(await walker.useOn('rs:stone_tablet', 'Archaeological expert', 'npc'));
            expect(paid).toContain('The expert gives you 2 gold bars as payment.');
            expect(isDone(walker.me)).toBe(true);
            await walker.window();
            const scroll = said(await walker.screen());
            ['You have completed Digsite Quest!', '2 Quest Points', '15,300 Mining XP', '2,000 Herblore XP', '2 Gold Bars'].forEach(line =>
                expect(scroll).toContain(line),
            );
            await player.screenshot('.harness/digsite-quest-scroll.png');
            await walker.closeScreen();
            expect([walker.count('rs:gold_bar'), walker.count('rs:stone_tablet')]).toEqual([2, 0]);
            expect(walker.me.skills.getLevel('mining')).toBeGreaterThan(before);
            expect(await page()).toContain('QUEST COMPLETE!');
            expect(said(await walker.talk('Archaeological expert'))).toContain('How goes the archaeology?');

            // He takes the lowest first; they are gone already, unless the first dig at level 3 had the talisman
            sheds('rs:level_1_certificate', 'rs:level_2_certificate');
            await walker.go(...WITH_CURATOR, 3);
            const cake = await walker.talk('Curator', ['Something to eat please.', 'Have you any interesting news?']);
            expect(said(cake)).toContain('Come and eat this cake I baked!');
            expect([walker.count('rs:chocolate_cake:0'), walker.count('rs:level_3_certificate')]).toEqual([1, 0]);
        },
        PLAY,
    );
});
