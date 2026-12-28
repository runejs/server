import { gameId } from '@engine/config/item-keys';
import {
    Poison,
    SUSPECTS,
    Stage,
    type Suspect,
    THREAD,
    hasFoundThread,
    hasMatchedPrints,
    isDone,
    murdererOf,
    poisonOf,
    stageOf,
} from '@plugins/quests/murder-mystery/case';
import { DAGGER, PUNGENT_POT, SILVER } from '@plugins/quests/murder-mystery/evidence';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Murder Mystery from the guards' plea to their thanks, on foot and by the client: the study, the window and the gate, six barrels on two floors, flour and
 * flypaper, the salesman at his inn, a lie and the place that disproves it. Whoever the murderer is: the scene asks nobody but the case itself, and only to
 * know whom it should find.
 */
describe('Murder Mystery', () => {
    const PLAY = 900_000;
    const BY_THE_GUARD = [2741, 3571] as const;
    const IN_THE_STUDY = [2746, 3577] as const;
    const LADDER = { x: 2737, y: 3582 };
    const BY_THE_LADDER = [2737, 3581] as const;
    const BY_THE_SACKS = [2731, 3581] as const;
    const BY_THE_FLOUR = [2734, 3581] as const;
    const BY_THE_SALESMAN = [2695, 3494] as const;
    /** Of all six: where one stands to reach their barrel, where they are met, and by what they lied about. */
    const WHERE: Record<
        Suspect,
        { barrel: [x: number, y: number, level: number]; met: [number, number, number]; place: [number, number, number] }
    > = {
        anna: { barrel: [2734, 3575, 0], met: [2734, 3575, 0], place: [2732, 3573, 0] },
        bob: { barrel: [2734, 3578, 0], met: [2747, 3559, 0], place: [2730, 3560, 0] },
        carol: { barrel: [2734, 3581, 1], met: [2734, 3581, 1], place: [2736, 3572, 0] },
        david: { barrel: [2734, 3578, 1], met: [2739, 3581, 0], place: [2740, 3575, 1] },
        elizabeth: { barrel: [2746, 3581, 1], met: [2746, 3581, 1], place: [2747, 3562, 0] },
        frank: { barrel: [2746, 3577, 1], met: [2742, 3577, 0], place: [2746, 3572, 0] },
    };
    const PLACE = { anna: 2650, bob: 2651, carol: 2652, david: 2653, elizabeth: 2654, frank: 2655 } as const;
    const ALL = Object.keys(SUSPECTS) as Suspect[];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const at = async () => [stageOf(walker.me), (await player.varp(192)).value >>> 0];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Murder Mystery');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const goes = async ([x, y, level]: readonly [number, number, number], near = 0): Promise<void> => {
        if (walker.at.level !== level) {
            await walker.go(...BY_THE_LADDER, 1);
            await walker.climb(level ? 'Climb-up' : 'Climb-down', LADDER);
        }
        await walker.go(x, y, near);
    };
    const culprit = (): Suspect => murdererOf(walker.me);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 195, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2741, y: 3566 },
            skills: { hitpoints: 80, defence: 80 },
            settings: { runEnabled: true },
            inventory: ['rs:pot'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'may look at nothing before the guards have asked for help, and is ignored',
        async () => {
            expect(await page()).toContain('I can start this quest by speaking to one of the');
            await goes(WHERE.anna.barrel, 1);
            await walker.use(2656, 'Search');
            expect(heard(`I need the guards' permission to do that.`)).toHaveLength(1);
            await walker.useNpc('Anna', 'Talk-to');
            expect(heard('She is ignoring you.')).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'is asked for help, and told that nobody is taken on a guess',
        async () => {
            await walker.go(...BY_THE_GUARD, 1);
            expect(said(await walker.talk('Guard', ['You should do your own dirty work.']))).toContain(
                'Get lost then, this is private property!',
            );
            expect(await at()).toEqual([Stage.notStarted, 0]);
            expect(said(await walker.talk('Guard', [`Sure, I'll help.`]))).toContain('every murder leaves clues to who done it');
            expect(await at()).toEqual([Stage.started, 1]);
            expect(said(await walker.talk('Guard', ['How did Lord Sinclair die?']))).toContain('there was an odd smell in the room.');
            const guess = said(
                await walker.talk('Guard', [
                    'I know who did it!',
                    'It was one of his family!',
                    'It was one of the men...',
                    `I'm certain it was Bob.`,
                ]),
            );
            expect(guess).toContain(`You wouldn't last a day in the guards`);
            const butler = said(await walker.talk('Guard', ['I know who did it!', 'The butler did it!'], 'Talk-to', 6));
            expect(butler).toContain('Although having said that the butler is kind of shifty looking...');
            expect(await page()).toContain('investigate everybody');
        },
        PLAY,
    );

    it(
        'finds the dagger and the pot, the thread at the window, and a dog that would have barked',
        async () => {
            await walker.go(...IN_THE_STUDY);
            expect(said(await walker.reachFor(DAGGER))).toContain('sturdy enough to have killed Lord Sinclair.');
            expect(said(await walker.reachFor(PUNGENT_POT))).toContain('Lord Sinclair was drinking from this before he died.');
            await walker.reachFor(DAGGER);
            expect(heard('I already have the murder weapon.')).toHaveLength(1);
            expect(said(await walker.use(2666, 'Investigate'))).toContain('Some thread seems to have been caught on a loose nail');
            const thread = THREAD[SUSPECTS[culprit()].thread];
            expect([walker.count(DAGGER), walker.count(PUNGENT_POT), walker.count(thread), hasFoundThread(walker.me)]).toEqual([
                1,
                1,
                1,
                true,
            ]);
            expect(said(await walker.use(2666, 'Investigate'))).toContain('You have already taken the thread.');
            expect(await page()).toMatch(/coloured thread[\s\S]*murder weapon[\s\S]*strange smelling pot/);
            expect(said(await walker.use(/Sturdy wooden gate/, 'Investigate'))).toContain('It must have been someone the dog knew');
        },
        PLAY,
    );

    it(
        'has what everybody has left their finger prints on, out of six barrels',
        async () => {
            for (const suspect of ALL) {
                await goes(WHERE[suspect].barrel, 1);
                expect(said(await walker.use(SILVER[suspect].barrel, 'Search'))).toContain(`You take ${SUSPECTS[suspect].name}'s`);
                expect(walker.count(SILVER[suspect].clean)).toBe(1);
            }
            await goes(WHERE.anna.barrel, 1);
            await walker.use(2656, 'Search');
            expect(heard(`I already have Anna's Necklace.`)).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'takes prints with flour and flypaper, and finds whose are on the dagger',
        async () => {
            // One sheet for the dagger and one for each of two people
            await walker.go(...BY_THE_SACKS);
            for (let sheet = 0; sheet < 3; sheet++) {
                expect(said(await walker.use('Sacks', 'Investigate', { choices: ['Yes, it might be useful.'] }))).toContain(
                    'You take a piece of fly paper.',
                );
            }
            await walker.go(...BY_THE_FLOUR);
            const flour = async () => walker.use('Barrel of flour', 'Take From');
            await flour();
            expect(said(await walker.useOn(PUNGENT_POT, 'Barrel of flour', 'object'))).toContain(`You probably shouldn't use evidence`);
            await walker.combine('rs:pot_of_flour', DAGGER);
            await walker.combine('rs:flypaper', 'rs:criminal_s_dagger:1814');
            expect([walker.count('rs:unknown_print'), walker.count(DAGGER), walker.count('rs:pot')]).toEqual([1, 1, 1]);
            // The murderer's last, so that somebody is cleared first
            const guilty = culprit();
            const innocent = ALL.find(suspect => suspect !== guilty)!;
            for (const suspect of [innocent, guilty]) {
                const { clean, floured, print } = SILVER[suspect];
                await flour();
                await walker.combine('rs:pot_of_flour', clean);
                await walker.combine('rs:flypaper', floured);
                const compared = said(await walker.combine(print, 'rs:unknown_print'));
                if (suspect === guilty) {
                    expect(heard(`The finger prints are an exact match to ${SUSPECTS[guilty].name}'s.`)).toHaveLength(1);
                } else {
                    expect(compared).toContain(`I guess that clears ${SUSPECTS[innocent].name} of the crime.`);
                    expect([walker.count(print), walker.count('rs:unknown_print')]).toEqual([0, 1]);
                }
            }
            expect([walker.count('rs:killer_s_print'), hasMatchedPrints(walker.me)]).toEqual([1, true]);
        },
        PLAY,
    );

    it(
        'hears of the salesman who bought his poison, and has the murderer lie about it',
        async () => {
            await walker.go(...BY_THE_SALESMAN, 2);
            const sold = said(await walker.talk('Poison Salesman', ['Who did you sell Poison to at the house?']));
            expect(sold).toContain('Anna, Bob, Carol, David, Elizabeth and Frank all bought a bottle!');
            const smelt = said(await walker.talk('Poison Salesman', ['I have this pot I found at the murder scene...']));
            expect(smelt).toContain('Perhaps someone else put it in his wine?');
            expect(poisonOf(walker.me)).toBe(Poison.sold);
            const guilty = culprit();
            const { name, thread } = SUSPECTS[guilty];
            // Too early for the place, which says nothing yet
            await goes(WHERE[guilty].place, 1);
            const boxes = await walker.use(PLACE[guilty], 'Investigate');
            expect([boxes, poisonOf(walker.me)]).toEqual([[], Poison.sold]);
            await goes(WHERE[guilty].met, 2);
            expect(said(await walker.talk(name, ['Do you recognise this thread?']))).toMatch(new RegExp(`trousers|${thread}`, 'i'));
            await walker.talk(name, [`Why'd you buy poison the other day?`]);
            expect(poisonOf(walker.me)).toBe(Poison.liedAbout);
        },
        PLAY,
    );

    it(
        'smells poison where somebody else has used it, and none where the murderer says so',
        async () => {
            const guilty = culprit();
            const innocent = ALL.find(suspect => suspect !== guilty)!;
            await goes(WHERE[innocent].place, 1);
            expect(said(await walker.use(PLACE[innocent], 'Investigate'))).toMatch(/poison/);
            expect(poisonOf(walker.me)).toBe(Poison.liedAbout);
            await goes(WHERE[guilty].place, 1);
            expect(said(await walker.use(PLACE[guilty], 'Investigate')).length).toBeGreaterThan(0);
            expect(poisonOf(walker.me)).toBe(Poison.disproved);
            expect(await page()).toContain('indisputable evidence');
        },
        PLAY,
    );

    it(
        'has the murderer taken by the guards, and their thanks',
        async () => {
            const guilty = culprit();
            await walker.item(SILVER.anna.clean, 'Wear');
            await walker.step(2);
            expect(walker.me.equipment.has(SILVER.anna.clean)).toBe(true);
            await goes([BY_THE_GUARD[0], BY_THE_GUARD[1], 0], 1);
            journal.splice(0);
            const closed = said(await walker.talk('Guard', ['I know who did it!']));
            expect(closed).toContain('I have conclusive proof who the killer was.');
            expect(closed).toContain(`It must have been ${SUSPECTS[guilty].name} who killed ${SUSPECTS[guilty].their} father.`);
            expect(closed).toContain('Please accept this reward from the family!');
            const screen = (await walker.screen()).join(' / ');
            for (const line of ['You have completed the Murder Mystery Quest!', '3 Quest Points', '2000 coins', '1406 Crafting XP']) {
                expect(screen).toContain(line);
            }
            await walker.closeScreen();
            expect([isDone(walker.me), ...(await at())]).toEqual([true, 2, 2]);
            const evidence = [
                DAGGER,
                PUNGENT_POT,
                'rs:killer_s_print',
                ...ALL.map(suspect => SILVER[suspect].clean),
                ...Object.values(THREAD),
            ];
            expect(evidence.filter(key => walker.count(key) > 0 || walker.me.equipment.has(key))).toEqual([]);
            expect([walker.count('rs:coins'), ticksOf(journal, 'experience', 'crafting').length]).toEqual([2_000, 1]);
            expect(await page()).toContain('QUEST COMPLETE!');
        },
        PLAY,
    );

    it(
        'is spoken to otherwise from then on, and leaves the evidence where it lies',
        async () => {
            expect(said(await walker.talk('Guard'))).toContain('No, your work here is done.');
            expect(said(await walker.talk('Hobbes'))).toContain('Thank you for all your help in solving the murder.');
            await walker.go(...IN_THE_STUDY);
            expect(said(await walker.reachFor(DAGGER))).toContain('The Guards will need it as evidence.');
        },
        PLAY,
    );
});
