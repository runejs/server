import { gameId } from '@engine/config/item-keys';
import { cleanupOf } from '@plugins/minigames/tai-bwo-cleanup/favour';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, lastOf, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Jungle Potion by clicks and wholly on foot, from Trufitus' hut to each herb in its turn, into the pothole cave and out of it, and to the
 * village that comes back once he has his potion. What must be so is plans/server/review/jungle-potion-should-be-so.md, made from the sources
 * before the quest was built.
 */
describe('Jungle Potion', () => {
    const VARP = 175;
    const PLAY = 1_200_000;
    const SCROLL = 277;
    const VINE_SEARCH = { movement: 2094, sound: 1957 };
    const HUT = { x: 2809, y: 3084 };
    /** Those about the village: hidden until it is done, each by a varbit of varp 534. */
    const VILLAGERS_VARP = 534;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = async () => (await player.varp(VARP)).value;
    /** The villagers who come back stand there as somebody of level 1 until they are seen. */
    const HARMLESS = 1;
    const isAboutTheVillage = ({ x, y }: { x: number; y: number }): boolean =>
        x > 2730 && x < 2900 && ((y > 2990 && y < 3150) || (y > 9450 && y < 9550));
    const toTrufitus = () => walker.go(HUT.x, HUT.y, 1);
    const objectAt = async ({ x, y }: { x: number; y: number }) =>
        (await player.look(6)).entities.filter(({ type, at }) => type === 'object' && at.x === x && at.y === y).map(({ id }) => id);
    /** Found, looked at for what it is, and brought to him. */
    const identifies = async (herb: string, known: string) => {
        expect(walker.count(herb)).toBe(1);
        await walker.item(herb, 'Identify');
        await walker.step(3);
        expect([walker.count(herb), walker.count(known)]).toEqual([0, 1]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 175, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { ...HUT, level: 0 },
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 99, herblore: 3 },
            quests: { 'rs:druidic_ritual': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // The jungle's spiders and tribesmen and the jogres of the cave are not what is tried here: a bite shuts the box that is open
        for (const npc of scene.world.npcList.filter(
            each => each?.exists && each.combatLevel > HARMLESS && isAboutTheVillage(each.position),
        )) {
            npc.despawn();
        }
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'begins with Trufitus, who wants snake weed first, and the villagers are not back yet',
        async () => {
            const said = await walker.talk('Trufitus', [
                'What does Bwana mean?',
                'Yes, of course I do.',
                'A proposition eh? Sounds interesting!',
                'Me? How can I help?',
                'It sounds like just the challenge for me.',
            ]);
            expect(said.join(' ')).toContain('the ground turns soft and the water kisses your feet.');
            expect(await stage()).toBe(1);
            expect((await player.varp(VILLAGERS_VARP)).value).toBe(0);
        },
        PLAY,
    );

    it(
        'has a vine searched for ten ticks, as recorded, and leaves it bare',
        async () => {
            await walker.go(2764, 3045, 2);
            journal.splice(0);
            await walker.use('Marshy jungle vine', 'Search', { near: { x: 2763, y: 3044 } });
            const [began] = ticksOf(journal, 'line', 'You search the vine...');
            const lastStep = lastOf(journal, 'step', began);
            // Recorded: two ticks after the last step (1148 t1855, t1857), or at once without one
            if (lastStep !== undefined) {
                expect(began - lastStep).toBeGreaterThanOrEqual(2);
            }
            expect(ticksOf(journal, 'gesture', VINE_SEARCH.movement)).toEqual([began]);
            expect(ticksOf(journal, 'sound', VINE_SEARCH.sound)).toEqual([began, began + 10]);
            expect(await stage()).toBe(2);
            await identifies('rs:herb', 'rs:snake_weed');
            await toTrufitus();
            const said = (await walker.talk('Trufitus', ['Of course!'])).join(' ');
            expect(said).toContain('You give the Snake Weed to Trufitus.');
            expect(said).toContain("to the east in its brother's shady profusion.");
            expect([await stage(), walker.count('rs:snake_weed')]).toEqual([3, 0]);
        },
        PLAY,
    );

    it.each([
        ['ardrigal', 'Palm tree', { x: 2870, y: 3115 }, 'rs:herb:1527', 'rs:ardrigal', 2578, 5],
        ['sito foil', 'Scorched earth', { x: 2790, y: 3049 }, 'rs:herb:1529', 'rs:sito_foil', 2580, 7],
        ['volencia moss', 'Rock', { x: 2851, y: 3033 }, 'rs:herb:1531', 'rs:volencia_moss', 2582, 9],
    ])(
        'has the %s found at once, and used on Trufitus',
        async (_, thing, at, herb, known, bare, next) => {
            await walker.go(at.x, at.y, 3);
            journal.splice(0);
            await walker.use(thing, 'Search', { near: at });
            expect(ticksOf(journal, 'line', 'You search the ')).toHaveLength(1);
            expect(await objectAt(at)).toContain(bare);
            expect(await stage()).toBe(next - 1);
            await identifies(herb, known);
            await toTrufitus();
            await walker.useOn(known, 'Trufitus', 'npc');
            expect([await stage(), walker.count(known)]).toEqual([next, 0]);
        },
        PLAY,
    );

    it(
        'has the rogue purse in the cave under the northern cliffs, a question before one goes in',
        async () => {
            await walker.go(2824, 3121, 2);
            expect(await walker.use('Rocks', 'Search', { choices: ["No thanks, I'll give it a miss."] })).toContain(
                'You decide to stay where you are!',
            );
            expect(walker.at.y).toBeLessThan(4000);
            await walker.use('Rocks', 'Search', { choices: ["Yes, I'll enter the cave."] });
            expect([walker.at.x, walker.at.y]).toEqual([2830, 9520]);
            await walker.use('Fungus covered Cavern wall', 'Search');
            expect(await stage()).toBe(10);
            await identifies('rs:herb:1533', 'rs:rogues_purse');
            await walker.go(2830, 9520, 1);
            await walker.use('Hand holds', 'Climb');
            expect([walker.at.x, walker.at.y]).toEqual([2823, 3120]);
        },
        PLAY,
    );

    it(
        'ends with his potion: the scroll, 775 of Herblore, a point, and the villagers back',
        async () => {
            const { herblore } = walker.me.skills;
            const [before, points] = [herblore.exp, walker.me.getQuestPoints()];
            await toTrufitus();
            journal.splice(0);
            await walker.talk('Trufitus', ['Of course!']);
            expect(await stage()).toBe(12);
            expect([herblore.exp - before, walker.me.getQuestPoints() - points]).toEqual([775, 1]);
            expect(ticksOf(journal, 'opens', SCROLL)).toHaveLength(1);
            await walker.closeScreen();
            // His levels of Herblore are told once the scroll is shut
            await walker.outcome([], 3);
            expect((await player.varp(VILLAGERS_VARP)).value).not.toBe(0);
            expect((await walker.talk('Trufitus')).join(' ')).toContain('You should deliver the good news to Bwana Timfraku');
            await walker.go(2815, 3081, 2);
            await walker.talk('Murcaily', ['Is there anything interesting to do here?', 'Ok, thanks.']);
            expect(cleanupOf(walker.me).told).toBe(true);
        },
        PLAY,
    );

    it(
        'has him buy a herb afterwards for a coin or four, and the vines still bear',
        async () => {
            walker.me.giveItem('rs:sito_foil');
            await toTrufitus();
            await walker.useOn('rs:sito_foil', 'Trufitus', 'npc');
            const coins = walker.me.inventory.amount(gameId('rs:coins'));
            expect(coins).toBeGreaterThanOrEqual(1);
            expect(coins).toBeLessThanOrEqual(4);
            await walker.go(2764, 3045, 2);
            await walker.use('Marshy jungle vine', 'Search');
            expect(walker.count('rs:herb')).toBe(1);
        },
        PLAY,
    );
});
