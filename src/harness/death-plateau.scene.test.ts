import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { ON_SCROLL, ORDER } from '@plugins/quests/death-plateau/castle';
import { CONTINUE, ROLL, TABLE } from '@plugins/quests/death-plateau/dice';
import { COMBINATION, IOU, Stage, WayUp, haroldIsDrunk, isDone, stageOf, wayUpOf } from '@plugins/quests/death-plateau/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Death Plateau whole, on foot and by the client: Denulth's camp, Eohric up in the castle, Harold behind his door, his ale, his Blurberry special
 * and his dice, the six stones and the archer behind the lock; Saba's cave, Tenzing's hut, the boots, the certificate and the spikes, the back door,
 * the stile and the secret way to its end. plans/server/review/quest-death-plateau.md.
 */
describe('Death Plateau', () => {
    const PLAY = 900_000;
    const BY_DENULTH = [2896, 3529] as const;
    /** Between his gate, which has to be opened, and his door. */
    const IN_TENZINGS_GARDEN = [2824, 3555] as const;
    const BY_CASTLE_STAIRS = [2897, 3565] as const;
    const HAROLDS_DOOR = { x: 2906, y: 3543 };
    const DICE_STAKE = 500;
    const SOUND = { knock: 1735, dice: 1475, unlocks: 1473 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const at = async () => [
        stageOf(walker.me),
        wayUpOf(walker.me),
        (await player.varp(314)).value >>> 0,
        (await player.varp(315)).value >>> 0,
    ];
    const heard = (what: Entry['what'], detail: Entry['detail']): number[] => ticksOf(journal, what, detail);
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Death Plateau');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const shows = async (child: number): Promise<string | undefined> =>
        ((await player.interfaces()).widgets.screen ?? []).find(({ ref }) => ref === `widget:${(TABLE << 16) | child}`)?.text ?? undefined;
    const upToHarold = async (): Promise<void> => {
        await walker.go(2914, 3537);
        await walker.climb('Climb-up');
        await walker.go(2907, 3544, 1);
        const knocked = said(await walker.use('Door', 'Open', { near: HAROLDS_DOOR, quiet: 5 }));
        expect(knocked).toContain('You knock on the door.');
        expect(knocked).toContain('Harold Come in!');
        expect(walker.at.y).toBeLessThan(HAROLDS_DOOR.y);
    };
    const downFromHarold = async (): Promise<void> => {
        await walker.go(2906, 3542);
        await walker.use('Door', 'Open', { near: HAROLDS_DOOR, quiet: 4 });
        expect(walker.at.y).toBe(HAROLDS_DOOR.y);
        await walker.climb('Climb-down', { x: 2914, y: 3540 });
    };
    const upToEohric = async (): Promise<void> => {
        await walker.go(...BY_CASTLE_STAIRS, 1);
        await walker.climb('Climb-up');
    };
    const downFromEohric = (): Promise<void> => walker.climb('Climb-down', { x: 2897, y: 3567 });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 314, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2899, y: 3535 },
            skills: { attack: 1, hitpoints: 90, defence: 90 },
            settings: { runEnabled: true },
            inventory: [
                { itemId: gameId('rs:coins'), amount: 1000 },
                { itemId: gameId('rs:asgarnian_ale'), amount: 1 },
                { itemId: gameId('rs:blurberry_special'), amount: 1 },
                { itemId: gameId('rs:iron_bar'), amount: 1 },
                ...Array.from({ length: 10 }, () => ({ itemId: gameId('rs:bread'), amount: 1 })),
                ...Array.from({ length: 10 }, () => ({ itemId: gameId('rs:trout'), amount: 1 })),
            ],
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked of the player by Denulth, for whom the trolls on the plateau are too many',
        async () => {
            await walker.go(...BY_DENULTH, 2);
            const asked = said(
                await walker.talk('Denulth', ['Do you have any quests for me?', 'No but perhaps I could try and find one?']),
            );
            expect(asked).toContain('Do you know of such a path?');
            expect(asked).toContain("Why we couldn't just have a key is beyond me!");
            expect(await at()).toEqual([Stage.started, WayUp.unknown, 10, 0]);
            expect(await page()).toContain('I also need to find the combination to the');
        },
        PLAY,
    );

    it(
        'is not let into a bedroom without a reason, and finds the equipment room locked',
        async () => {
            await walker.go(2895, 3566, 1);
            journal.splice(0);
            await walker.use('Large door', 'Open', { near: { x: 2894, y: 3566 } });
            expect(heard('line', 'The door is locked.')).toHaveLength(1);
            await walker.go(2914, 3537);
            await walker.climb('Climb-up');
            await walker.go(2907, 3544, 1);
            expect(said(await walker.use('Door', 'Open', { near: HAROLDS_DOOR }))).toContain(
                "I'd better not go into someone's bedroom without a reason!",
            );
            await walker.climb('Climb-down', { x: 2914, y: 3540 });
        },
        PLAY,
    );

    it(
        'hears of Harold from Eohric, is sent off by him, and hears what loosens his tongue',
        async () => {
            await upToEohric();
            expect(said(await walker.talk('Eohric', ["I'm looking for the guard that was on last night."]))).toContain(
                "He's a nice lad, if a little dim.",
            );
            await downFromEohric();
            journal.splice(0);
            await upToHarold();
            // The knock with its box, as recorded (OSRS 3247 t36)
            expect(heard('sound', SOUND.knock)).toEqual(heard('line', 'You knock on the door.'));
            expect(said(await walker.talk('Harold', ["You're the guard that was on duty last night?"]))).toContain(
                "I don't want to talk about it!",
            );
            expect(said(await walker.talk('Harold', ["You're the guard that was on duty last night?"]))).toContain(
                "I said I don't want to talk about it!",
            );
            await downFromHarold();
            await upToEohric();
            expect(said(await walker.talk('Eohric'))).toContain("Perhaps he'd open up after a drink?");
            expect(said(await walker.talk('Eohric'))).toContain('Yes, if you buy Harold a beer he might talk to you.');
            expect(await at()).toEqual([Stage.knowsHisWeakness, WayUp.unknown, 40, 0]);
            await downFromEohric();
        },
        PLAY,
    );

    it(
        'buys Harold an ale and a Blurberry special',
        async () => {
            await upToHarold();
            journal.splice(0);
            const ale = said(
                // Held out to him, which is asked for as if by a talk, with its hello
                await walker.useOn('rs:asgarnian_ale', 'Harold', 'npc', {
                    choices: ['Where were you when you last had the combination?'],
                    quiet: 8,
                }),
            );
            expect(ale).toContain('Hello there.');
            expect(ale).toContain("Now you're talking! An Asgarnian Ale please!");
            expect(ale).toContain('You give Harold an Asgarnian Ale.');
            expect(ale).toContain('Arrh. That hit the spot!');
            expect(ale).toContain('I need another beer.');
            expect(walker.count('rs:asgarnian_ale')).toBe(0);
            const special = said(await walker.useNpc('Harold', 'Talk-to', { choices: ['Can I buy you a drink?'], quiet: 14 }));
            expect(special).toContain('I really fancy one of those Blurberry Specials.');
            expect(special).toContain('Now THAT hit the spot!');
            expect([walker.count('rs:blurberry_special'), haroldIsDrunk(walker.me)]).toEqual([0, true]);
            expect(await at()).toEqual([Stage.boughtHimAle, WayUp.unknown, 50, 0]);
        },
        PLAY,
    );

    it(
        'plays him at dice until he has nothing left but paper, on whose back is the combination',
        async () => {
            const dice = await walker.useNpc('Harold', 'Talk-to', { choices: ['Would you like to gamble?'], quiet: 2 });
            expect(said(dice)).toContain('Place your betsh pleashe!');
            journal.splice(0);
            await player.say(String(DICE_STAKE));
            await walker.step(2);
            expect(said(await walker.outcome([], 1))).toContain('Right...er...here goes...');
            await walker.window();
            expect([await shows(33), await shows(31), await shows(32)]).toEqual(['Harold rolls...', `${DICE_STAKE}`, `${DICE_STAKE}`]);
            for (let tick = 0; tick < 14 && (await shows(33)) !== 'Your roll...'; tick++) {
                await walker.step();
            }
            const [first, second] = heard('sound', SOUND.dice);
            expect(second - first).toBe(3);
            await walker.press(TABLE, ROLL);
            for (let tick = 0; tick < 14 && !/^You (win|lose)!$/.test((await shows(33)) ?? ''); tick++) {
                await walker.step();
            }
            expect(heard('sound', SOUND.dice)).toHaveLength(4);
            expect(journal.filter(({ what }) => what === 'jingle')).toHaveLength(1);
            await walker.press(TABLE, CONTINUE);
            const broke = said(await walker.outcome([], 4));
            expect(broke).toContain('Um...not enough money.');
            expect(broke).toContain('Harold has given you some of your winnings!');
            expect(broke).toContain('Harold has given you an IOU scribbled on some paper.');
            // What he had when he sat down, and not the stake
            expect([walker.count('rs:coins'), walker.count(IOU)]).toEqual([1100, 1]);
            expect(await at()).toEqual([Stage.hasIou, WayUp.unknown, 55, 0]);
            expect((await page()).replace(/\s+/g, ' ')).toContain('He wrote out an IOU.');

            await walker.item(IOU, 'Read');
            expect(said(await walker.outcome([], 3))).toContain('You have found the combination!');
            expect([walker.count(IOU), walker.count(COMBINATION)]).toEqual([0, 1]);
            await walker.item(COMBINATION, 'Read');
            await walker.window();
            expect(await walker.screen()).toEqual(ON_SCROLL.filter(Boolean));
            await walker.closeScreen();
            await downFromHarold();
        },
        PLAY,
    );

    it(
        'lays the stone balls as it says, and the door gives; behind it an archer has waited since last night',
        async () => {
            // Between the stones and the low wall to the west of them
            await walker.go(2893, 3563);
            for (const ball of Object.keys(ORDER)) {
                await walker.take(ball);
            }
            journal.splice(0);
            for (const [ball, [x, y]] of Object.entries(ORDER)) {
                expect(heard('line', 'The equipment room door has unlocked.')).toEqual([]);
                await walker.useOn(ball, 'Stone Mechanism', 'object', { near: { x, y }, quiet: 2 });
            }
            expect(heard('line', 'The equipment room door has unlocked.')).toHaveLength(1);
            expect(heard('sound', SOUND.unlocks)).toEqual(heard('line', 'The equipment room door has unlocked.'));
            expect(await at()).toEqual([Stage.unlockedDoor, WayUp.unknown, 70, 0]);
            await walker.use('Large door', 'Open', { near: { x: 2894, y: 3566 } });
            expect(walker.at.y).toBe(3567);
            await walker.climb('Climb-up', { x: 2891, y: 3571 });
            expect(said(await walker.talk('Archer'))).toContain("I've been trapped here since last night!");
            await walker.climb('Climb-down', { x: 2891, y: 3571 });
            await walker.use('Large door', 'Open', { near: { x: 2894, y: 3566 } });
            expect(walker.at.y).toBeLessThan(3567);
        },
        PLAY,
    );

    it(
        'hears of a sherpa from Saba, and is let in by him',
        async () => {
            await walker.go(2859, 3576, 1);
            await walker.use('Cave Entrance', 'Enter');
            await walker.go(2269, 4757, 2);
            expect(said(await walker.talk('Saba', ['Do you know of another way up Death Plateau?']))).toContain(
                'Before the trolls came there used to be a nettlesome Sherpa',
            );
            expect(await at()).toEqual([Stage.unlockedDoor, WayUp.heardOfSherpa, 70, 1]);
            await walker.go(2269, 4753, 1);
            await walker.use('Cave Exit', 'Exit');
            await walker.go(...IN_TENZINGS_GARDEN);
            const knocked = said(await walker.use('Door', 'Open', { near: { x: 2822, y: 3555 }, quiet: 5 }));
            expect(knocked).toContain('No milk today! Thank you!');
            expect(knocked).toContain("Oh...OK. You'd better come in then.");
            expect(walker.at.x).toBeLessThanOrEqual(2822);
            expect(said(await walker.talk('Tenzing', ["OK, I'll get those for you."]))).toContain(
                'Tenzing has given you his climbing boots.',
            );
            expect(await at()).toEqual([Stage.unlockedDoor, WayUp.metTenzing, 70, 2]);
        },
        PLAY,
    );

    it(
        'cannot wear them, nor leave by the back',
        async () => {
            journal.splice(0);
            await walker.item('rs:climbing_boots', 'Wear');
            await walker.step();
            expect(heard('line', "The sherpa's feet must be very small; I can't get them on.")).toHaveLength(1);
            expect(said(await walker.use('Door', 'Open', { near: { x: 2820, y: 3557 } }))).toContain('This is private property!');
        },
        PLAY,
    );

    it(
        "has the boots spiked, for Dunstan's son's place in the Guard",
        async () => {
            await walker.go(2920, 3573, 2);
            expect(said(await walker.talk('Dunstan'))).toContain("You'll need to bring an Iron bar for the spikes!");
            await walker.go(...BY_DENULTH, 2);
            expect(said(await walker.talk('Denulth'))).toContain('Denulth has given you a certificate.');
            await walker.go(2920, 3573, 2);
            const spiked = said(await walker.talk('Dunstan'));
            expect(spiked).toContain('You give Dunstan the certificate.');
            expect(spiked).toContain('Dunstan has given you the Spiked boots.');
            expect([walker.count('rs:iron_bar'), walker.count('rs:climbing_boots'), walker.count('rs:spiked_boots')]).toEqual([0, 0, 1]);
            expect(await at()).toEqual([Stage.unlockedDoor, WayUp.gaveCertificate, 70, 5]);
        },
        PLAY,
    );

    it(
        'brings Tenzing his winter, and walks the secret way to its end',
        async () => {
            await walker.go(...IN_TENZINGS_GARDEN);
            await walker.use('Door', 'Open', { near: { x: 2822, y: 3555 }, quiet: 5 });
            const mapped = said(await walker.talk('Tenzing'));
            expect(mapped).toContain("I'm now ready for the winter!");
            expect(mapped).toContain('Tenzing has given you a map of the secret way!');
            expect([walker.count('rs:bread'), walker.count('rs:trout'), walker.count('rs:spiked_boots')]).toEqual([0, 0, 0]);
            await walker.use('Door', 'Open', { near: { x: 2820, y: 3557 } });
            expect(walker.at.y).toBeGreaterThanOrEqual(3558);
            await walker.go(2817, 3561, 1);
            await walker.use('Stile', 'Climb-over');
            expect(walker.at.y).toBeGreaterThanOrEqual(3563);
            journal.splice(0);
            await walker.go(2866, 3609, 1);
            const seen = said(await walker.outcome([], 3));
            expect(heard('line', 'You can see that there are no trolls on the secret path.')).toHaveLength(1);
            expect(await at()).toEqual([Stage.unlockedDoor, WayUp.walked, 70, 8]);
            expect([...walker.chat, seen].join(' ')).toContain('You should go and speak to Denulth.');
            expect(await page()).toContain("I've completed my mission.");
        },
        PLAY,
    );

    it(
        'is an honorary member of the Imperial Guard',
        async () => {
            const before = walker.me.skills.attack.exp;
            // Down by the rocks over Burthorpe, which ask for no boots of whoever goes down
            await walker.go(2880, 3596);
            await walker.use('Rocks', 'Climb', { near: { x: 2880, y: 3595 } });
            expect([walker.at.x, walker.at.y]).toEqual([2880, 3593]);
            await walker.go(...BY_DENULTH, 2);
            const thanked = said(await walker.talk('Denulth'));
            expect(thanked).toContain('Excellent, this looks perfect. They will never see us coming.');
            expect(thanked).toContain('You give Denulth the combination to the equipment room.');
            expect(thanked).toContain('You are now an honorary member of the Imperial Guard!');
            await walker.window();
            expect(await walker.screen()).toContain('You have completed the Death Plateau Quest!');
            await walker.closeScreen();
            await walker.outcome([], 3);
            expect(isDone(walker.me)).toBe(true);
            expect([walker.me.skills.attack.exp - before, walker.count('rs:steel_claws')]).toEqual([3000, 1]);
            expect(await at()).toEqual([80, WayUp.walked, 80, 8]);
            expect(await page()).toContain('QUEST COMPLETE!');
            expect(said(await walker.talk('Denulth', ['See you about Denulth!']))).toContain('Welcome back friend!');
        },
        PLAY,
    );

    it(
        'buys boots of Tenzing in his own size, and wears them',
        async () => {
            walker.me.teleport(new Position(2824, 3555, 0));
            await walker.step(3);
            await walker.use('Door', 'Open', { near: { x: 2822, y: 3555 }, quiet: 4 });
            const coins = walker.count('rs:coins');
            const sold = said(await walker.talk('Tenzing', ['Can I buy some Climbing boots?', 'OK, sounds good.', 'Nothing, thanks!']));
            expect(sold).toContain('Tenzing has given you some Climbing boots.');
            expect([coins - walker.count('rs:coins'), walker.count('rs:climbing_boots')]).toEqual([12, 1]);
            await walker.item('rs:climbing_boots', 'Wear');
            await walker.step();
            expect(walker.me.isItemEquipped('rs:climbing_boots')).toBe(true);
        },
        PLAY,
    );
});
