import { Position } from '@engine/world/position';
import { LOCK } from '@plugins/quests/tribal-totem/mansion';
import { LABEL, Stage, TOTEM, isDone, stageOf } from '@plugins/quests/tribal-totem/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Tribal Totem from Kangai Mau's plea to his fish, on foot and by the client: the gardener's slip, two crates and a label, Cromperty's block,
 * the lock, the stairs with their trap and out of the sewers again, the chest, and the front door from inside. The sea between Brimhaven and
 * Ardougne alone is crossed at once: its ships have scenes of their own.
 */
describe('Tribal Totem', () => {
    const PLAY = 900_000;
    const BY_KANGAI = [2791, 3181] as const;
    const ARDOUGNE = new Position(2655, 3284, 0);
    const BRIMHAVEN = new Position(2791, 3179, 0);
    const DEPOT = [2649, 3272] as const;
    const FRONT_DOOR = { x: 2635, y: 3321 };
    const LOCKED_DOOR = { x: 2634, y: 3323 };
    const CHEST = { x: 2638, y: 3324 };
    const INVENTED = ['So what have you invented?', 'Can I be teleported please?', 'Yes, that sounds good. Teleport me!'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const varp = async (): Promise<number> => (await player.varp(200)).value >>> 0;
    const at = async () => [stageOf(walker.me), await varp()];
    const crosses = async (to: Position): Promise<void> => {
        walker.me.teleport(to.copy());
        await walker.step(3);
    };
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Tribal Totem');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    /** By the wizard to wherever the other block is. */
    const isTeleported = async (): Promise<void> => {
        await walker.go(2683, 3324, 1);
        await walker.talk('Wizard Cromperty', INVENTED);
        for (let tick = 0; tick < 10 && walker.at.x > 2660; tick++) {
            await walker.step();
        }
        await walker.step(2);
    };
    const letters = async (): Promise<string> => {
        const { screen = [] } = (await player.interfaces()).widgets;
        return LOCK.letters.map(child => screen.find(({ ref }) => ref === `widget:${(LOCK.widgetId << 16) | child}`)?.text).join('');
    };
    /** Through the plain door between the crate and the lock. */
    const goesToLock = (): Promise<void> => walker.go(LOCKED_DOOR.x, LOCKED_DOOR.y);
    const opensLockWindow = async (): Promise<void> => {
        await goesToLock();
        await walker.use('Door', 'Open', { near: LOCKED_DOOR, quiet: 2 });
        expect((await player.look(0)).interfaces.screen).toBe(LOCK.widgetId);
        expect(await letters()).toBe('AAAA');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 200, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: BRIMHAVEN.x, y: BRIMHAVEN.y },
            skills: { thieving: 21, hitpoints: 80, defence: 80 },
            settings: { runEnabled: true },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked by Kangai Mau for the totem of his tribe',
        async () => {
            await walker.go(...BY_KANGAI, 1);
            const asked = said(
                await walker.talk('Kangai Mau', [
                    'Who are the Rantuki tribe?',
                    'Tell me of this mission.',
                    'Why does he have it?',
                    "How can I find Handelmort's house?",
                    'Ok, I will get it back.',
                ]),
            );
            expect(asked).toContain('A proud and noble tribe of Karamja.');
            expect(asked).toContain('put in his private museum.');
            expect(asked).toContain('Best of luck with that adventurer.');
            expect(await at()).toEqual([Stage.started, 1]);
            expect(said(await walker.talk('Kangai Mau'))).toContain('Bah, you no good.');
            expect(await page()).toContain('I need to get into Lord Handelmorts Mansion in');
        },
        PLAY,
    );

    it(
        'finds the mansion locked, and hears from the gardener what opens it',
        async () => {
            await crosses(ARDOUGNE);
            await walker.go(2635, 3313, 2);
            const slip = said(await walker.talk('Horacio', ['So... who are you?', 'So... do you garden round the back too?']));
            expect(slip).toContain("It's rather easy, it's his middle name.");
            journal.splice(0);
            await walker.use('Door', 'Open', { near: FRONT_DOOR });
            expect(heard('This door is securely locked.')).toHaveLength(1);
        },
        PLAY,
    );

    it(
        "puts Handelmort's label on the crate with the block, and has it delivered",
        async () => {
            await walker.go(...DEPOT, 1);
            expect(said(await walker.use(2708, 'Investigate'))).toContain('Senior Patents Clerk, Chamber of Invention');
            expect(said(await walker.use(2707, 'Investigate'))).toContain('You carefully peel it off and take it.');
            expect(walker.count(LABEL)).toBe(1);
            expect(said(await walker.use(2707, 'Investigate'))).toContain('You can see the gluey outline');
            const covered = said(await walker.useOn(LABEL, 2708, 'object'));
            expect(covered).toContain('covering it completely.');
            expect(covered).toContain('Now I just need someone to deliver it for me.');
            expect([walker.count(LABEL), ...(await at())]).toEqual([0, Stage.swappedLabel, 2]);
            expect(said(await walker.use(2708, 'Investigate'))).toContain('To Lord Handelmort, Handelmort Mansion, Ardougne.');
            const delivered = said(await walker.talk('RPDT employee', ['So, when are you going to deliver this crate?']));
            expect(delivered).toContain('Well... I guess we could do it now...');
            expect(await at()).toEqual([Stage.delivered, 3]);
        },
        PLAY,
    );

    it(
        'comes out beside the crate in the mansion, and opens the lock by his middle name',
        async () => {
            await isTeleported();
            expect(walker.at).toEqual({ x: 2638, y: 3321, level: 0 });
            expect(await at()).toEqual([Stage.insideMansion, 4]);
            expect(await page()).toContain('I need to find the combination for the security door.');

            journal.splice(0);
            await opensLockWindow();
            await walker.press(LOCK.widgetId, LOCK.enter);
            await walker.step(2);
            expect(heard('This combination is incorrect.')).toHaveLength(1);

            await opensLockWindow();
            for (const [button, times] of [
                [LOCK.forth[0], 10],
                [LOCK.back[1], 6],
                [LOCK.back[2], 9],
                [LOCK.back[3], 7],
            ] as const) {
                for (let time = 0; time < times; time++) {
                    await walker.press(LOCK.widgetId, button);
                }
            }
            // The last turn is still on its way to the client
            await walker.step();
            expect(await letters()).toBe('KURT');
            await walker.press(LOCK.widgetId, LOCK.enter);
            await walker.step(2);
            expect(heard('The combination seems correct!')).toHaveLength(1);
            await walker.use('Door', 'Open', { near: LOCKED_DOOR });
            expect(walker.at.x).toBe(2633);
            expect(await page()).toContain('I should find the Tribal Totem and return it!');
        },
        PLAY,
    );

    it(
        'falls through the trap in the stairs, and finds the way out of the sewers',
        async () => {
            journal.splice(0);
            const { level } = walker.me.skills.hitpoints;
            await walker.use('Stairs', 'Climb-up', { quiet: 6 });
            const [click] = heard('As you climb the stairs you hear a click...');
            expect([heard('You have fallen through a trap!'), ticksOf(journal, 'hurt')]).toEqual([[click + 3], [click + 6]]);
            expect(ticksOf(journal, 'sound', 2402)).toEqual([click]);
            const [hurt] = journal.filter(({ what }) => what === 'hurt').map(({ detail }) => detail);
            expect(hurt).toBe(Math.floor(level * 0.2) + 1);
            expect(walker.at).toEqual({ x: 2640, y: 9719, level: 0 });
            await walker.go(2632, 9695, 1);
            await walker.climb('Climb-up', { x: 2632, y: 9694 });
            expect(walker.at.y).toBeLessThan(3400);
        },
        PLAY,
    );

    it(
        'goes in once more, sees the trap, and takes the totem out of its chest',
        async () => {
            await isTeleported();
            expect(walker.at).toEqual({ x: 2638, y: 3321, level: 0 });
            // The lock stays open to whoever has solved it
            await goesToLock();
            await walker.use('Door', 'Open', { near: LOCKED_DOOR });
            expect(walker.at.x).toBe(2633);
            const trained = said(await walker.use('Stairs', 'Investigate'));
            expect(trained).toContain('Your trained senses as a thief enable you');
            journal.splice(0);
            await walker.use('Stairs', 'Climb-up');
            expect(heard('You climb up the stairs.')).toHaveLength(1);
            expect(walker.at).toEqual({ x: 2631, y: 3321, level: 1 });
            // Its room has a door
            await walker.go(2638, 3323);
            await walker.use('Chest', 'Open', { near: CHEST });
            expect([heard('You open the chest.').length, (await walker.seen('Chest', 'object', { near: CHEST }))?.id]).toEqual([1, 2710]);
            expect(said(await walker.use('Chest', 'Search', { near: CHEST }))).toContain('Inside the chest you find the tribal totem.');
            expect([walker.count(TOTEM), (await walker.seen('Chest', 'object', { near: CHEST }))?.id]).toEqual([1, 2709]);
            await walker.use('Chest', 'Open', { near: CHEST });
            await walker.use('Chest', 'Search', { near: CHEST });
            expect([heard('The chest is empty.').length, walker.count(TOTEM)]).toEqual([1, 1]);
            expect(await page()).toContain('I should take the tribal totem back to Kangai Mau in');
        },
        PLAY,
    );

    it(
        'leaves by the front door, and is paid in fish',
        async () => {
            await walker.climb('Climb-down', { x: 2631, y: 3322 });
            await walker.use('Door', 'Open', { near: LOCKED_DOOR });
            expect(walker.at.x).toBeGreaterThanOrEqual(2634);
            await walker.use('Door', 'Open', { near: FRONT_DOOR });
            expect(walker.at.y).toBeLessThanOrEqual(3321);
            await walker.go(2635, 3313, 1);

            await crosses(BRIMHAVEN);
            await walker.go(...BY_KANGAI, 1);
            const { thieving } = walker.me.skills;
            const before = thieving.exp;
            expect(said(await walker.talk('Kangai Mau'))).toContain('You hand over the Tribal Totem.');
            await walker.step(2);
            expect([isDone(walker.me), walker.count(TOTEM), walker.count('rs:swordfish'), thieving.exp - before]).toEqual([
                true,
                0,
                5,
                1775,
            ]);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Tribal Totem Quest!');
            expect(scroll).toContain('Swordfish');
            await walker.closeScreen();
            expect(await varp()).toBe(5);
            expect(said(await walker.talk('Kangai Mau'))).toContain('Many greetings esteemed thief.');
            expect(await page()).toContain('who rewarded me for all of my help.');
        },
        PLAY,
    );

    it(
        'has no more signal from the block afterwards',
        async () => {
            await crosses(ARDOUGNE);
            await walker.go(2683, 3324, 1);
            const odd = said(await walker.talk('Wizard Cromperty', INVENTED));
            expect(odd).toContain("I can't seem to get a signal...");
            await walker.step(6);
            expect(walker.at.x).toBeGreaterThan(2660);
        },
        PLAY,
    );
});
