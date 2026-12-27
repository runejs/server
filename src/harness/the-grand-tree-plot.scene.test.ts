import { BARK, GLOUGHS_JOURNAL, HAZELMERES_SCROLL, Stage, TRANSLATIONS, femiWas, stageOf } from '@plugins/quests/the-grand-tree/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * The Grand Tree up to the wreck on Karamja, on foot and by the client: Femi's boxes, down among the roots with the King, over the hills to
 * Hazelmere and back with his words, Glough, Charlie, the journal, the prison and the glider.
 */
describe('The Grand Tree, to the wreck of the glider', () => {
    const PLAY = 1_800_000;
    const BEFORE_GATE = { x: 2461, y: 3381 };
    const IN_THE_TREE = [2466, 3494] as const;
    const TREE_LADDER = { x: 2466, y: 3495 };
    const GLOUGHS_LADDER = { x: 2476, y: 3463 };
    const HAZELMERES_LADDER = { x: 2677, y: 3087 };
    const NARNODE = 'King Narnode Shareen';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    const BY_THE_WRECK = ['rs:jogre', 'rs:jungle_spider'];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(150)).value >>> 0;
    const at = async () => [stageOf(walker.me), await varp()];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'The Grand Tree');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };
    const toKing = () => walker.go(...IN_THE_TREE, 1);
    /** By a click of its own: the gate is two tiles deep, and the walker finds no way into the inner one. */
    const leavesStronghold = async () => {
        await walker.go(2461, 3386, 1);
        await walker.use('Gate', 'Open', { near: { x: 2459, y: 3383 }, quiet: 6 });
        expect(walker.at.y).toBeLessThan(3383);
    };
    const upToCharlie = async () => {
        for (let level = 0; level < 3; level++) {
            await walker.climb('Climb-up', TREE_LADDER);
        }
        await walker.go(2466, 3496);
    };
    const downToKing = async () => {
        for (let level = 0; level < 3; level++) {
            await walker.climb('Climb-down', TREE_LADDER);
        }
        await toKing();
    };
    const toGlough = async () => {
        await walker.go(GLOUGHS_LADDER.x, GLOUGHS_LADDER.y - 1, 1);
        await walker.climb('Climb-up', GLOUGHS_LADDER);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 150, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: BEFORE_GATE,
            skills: { attack: 90, strength: 90, defence: 90, hitpoints: 90, agility: 30 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'helps Femi with her boxes at the gate, which opens the next time',
        async () => {
            const asked = said(await walker.use('Gate', 'Open', { near: { x: 2459, y: 3383 }, choices: ['OK then.'], quiet: 12 }));
            expect(asked).toContain('Could you help me lift these boxes?');
            expect(asked).toContain('Thanks again friend!');
            expect(femiWas(walker.me)).toBe('helped');
            expect(ticksOf(journal, 'gesture', 827)).toHaveLength(2);
            await walker.go(2461, 3390, 1);
            await toKing();
        },
        PLAY,
    );

    it(
        'goes down among the roots with the King, and up again with a sample and a book',
        async () => {
            const said1 = said(await walker.talk(NARNODE, ["You seem worried, what's up?", "I'd be happy to help!"]));
            expect(said1).toContain('Not here, follow me.');
            expect(said1).toContain('These, my friend, are the foundations of the stronghold.');
            expect(said1).toContain('an island east of Yanille.');
            expect(said1).toContain("I'll show you the way back up.");
            expect(walker.at.y).toBeLessThan(6400);
            expect([walker.count(BARK), walker.count(TRANSLATIONS)]).toEqual([1, 1]);
            expect(await at()).toEqual([Stage.started, 10]);
            expect(await page()).toContain('sample of');
            await walker.item(TRANSLATIONS, 'Read');
            await walker.window();
            expect(said(await walker.screen())).toContain('arpos: rocks');
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'hears Hazelmere, and has his words on a scroll',
        async () => {
            await leavesStronghold();
            await walker.go(2677, 3089, 1);
            await walker.climb('Climb-up', HAZELMERES_LADDER);
            const heard = said(await walker.talk('Hazelmere'));
            expect(heard).toContain('Blah. Blah, blah, blah, blah...blah!');
            expect(heard).toContain('You give the bark sample to Hazelmere.');
            expect(heard).toContain('Hazelmere has given you the scroll.');
            expect([walker.count(BARK), walker.count(HAZELMERES_SCROLL), ...(await at())]).toEqual([0, 1, Stage.heardHazelmere, 20]);
            await walker.item(HAZELMERES_SCROLL, 'Read');
            await walker.window();
            expect(await walker.screen()).toContain('Es lemanto meso pro eis prit ta Cinqo mond.');
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'tells the King, wrongly at first',
        async () => {
            await walker.climb('Climb-down', HAZELMERES_LADDER);
            await walker.go(2461, 3381, 1);
            await toKing();
            const wrong = [
                'I think so!',
                'The time has come to attack!',
                'None of the above.',
                'Time passes us by.',
                'You must use force!',
            ];
            expect(said(await walker.talk(NARNODE, [...wrong, 'The tree will die in five days!']))).toContain(
                "that doesn't sound like Hazelmere!",
            );
            expect(await at()).toEqual([Stage.heardHazelmere, 20]);
            const right = said(
                await walker.talk(NARNODE, [
                    'I think so!',
                    'None of the above.',
                    'None of the above.',
                    "A man came to me with the King's seal.",
                    'I gave the man Daconia rocks.',
                    'And Daconia rocks will kill the tree!',
                ]),
            );
            expect(right).toContain("Of course! I should've known!");
            expect(await at()).toEqual([Stage.toldKing, 30]);
        },
        PLAY,
    );

    it(
        'tells Glough, hears of the prisoner, and hears him',
        async () => {
            await toGlough();
            expect(said(await walker.talk('Glough'))).toContain('The gnome is munching on a worm hole.');
            expect(await at()).toEqual([Stage.toldGlough, 40]);
            await walker.climb('Climb-down', GLOUGHS_LADDER);
            await toKing();
            expect(said(await walker.talk(NARNODE))).toContain('He found a human sneaking around!');
            await upToCharlie();
            expect(said(await walker.talk('Charlie'))).toContain('Glough paid me to go to this gnome on a hill.');
            expect(await at()).toEqual([Stage.heardPrisoner, 60]);
            await downToKing();
            expect(said(await walker.talk(NARNODE))).toContain("That's absurd! He's just trying to save himself!");
        },
        PLAY,
    );

    it(
        "finds Glough's journal, and is locked up for asking",
        async () => {
            await toGlough();
            await walker.use('Cupboard', 'Open', { near: { x: 2476, y: 3465 } });
            expect(said(await walker.use('Cupboard', 'Search', { near: { x: 2476, y: 3465 } }))).toContain(
                "You've found Glough's Journal!",
            );
            expect([walker.count(GLOUGHS_JOURNAL), ...(await at())]).toEqual([1, Stage.foundJournal, 70]);
            await walker.item(GLOUGHS_JOURNAL, 'Read');
            await walker.window();
            expect(said(await walker.screen())).toContain('The migration failed!');
            await walker.closeScreen();
            // They stand there for three ticks before Charlie speaks, and again before the King does
            const accused = said([...(await walker.talk('Glough')), ...(await walker.outcome([], 8))]);
            expect(accused).toContain('Guards! Guards!');
            expect(accused).toContain('Come with me!');
            expect(accused).toContain('So they got you as well?');
            expect(accused).toContain('The sea men use the password Ka-Lu-Min.');
            expect(accused).toContain('Let me get you out of there.');
            expect(accused).toContain('Let my glider pilot fly you away until things calm down around here.');
            expect(walker.at).toEqual({ x: 2465, y: 3496, level: 3 });
            expect(await at()).toEqual([Stage.outOfPrison, 80]);
            expect(said(await walker.talk('Charlie'))).toContain("I can't figure this out Charlie!");
        },
        PLAY,
    );

    it(
        'may not leave by the gate',
        async () => {
            await downToKing();
            await walker.go(2461, 3386, 1);
            expect(said(await walker.use('Gate', 'Open', { near: { x: 2459, y: 3383 } }))).toContain('Halt, human!');
            expect(walker.at.y).toBeGreaterThan(3383);
        },
        PLAY,
    );

    it(
        'comes down on Karamja with Captain Errdo',
        async () => {
            await toKing();
            await upToCharlie();
            await walker.go(2465, 3500, 1);
            // Jogres and spiders strike whoever comes down there, and a blow ends a talk: here it is to be heard out
            for (const beast of scene.world.npcList.filter(npc => npc?.exists && BY_THE_WRECK.includes(npc.key))) {
                beast.despawn();
            }
            const flown = said([...(await walker.talk('Captain Errdo', ['Take me to Karamja please!'])), ...(await walker.outcome([], 8))]);
            expect(flown).toContain("Hold on tight, it'll be a rough ride.");
            expect(flown).toContain('Sorry about that.');
            expect(flown).toContain('Take care little man.');
            expect(walker.at).toEqual({ x: 2917, y: 3058, level: 0 });
            expect(await page()).toContain('Ka-Lu-Min');
        },
        PLAY,
    );
});
