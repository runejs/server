import { Position } from '@engine/world/position';
import { ALOMONE, CHEST_KEY, COINS, HAZEEL, MARK, POISON, SCROLL, Stage, isDone, stageOf } from '@plugins/quests/hazeel-cult/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { boardsRaft, goesToCave, leavesCave, turnsValvesRight } from './util/sewer-raft';
import { Walker } from './util/walker/walker';

/**
 * Hazeel Cult for Hazeel, on foot and by the client: the poison in the soup, the amulet, the islands one by one, the wall that turns, the scroll
 * in its chest, and Lord Hazeel out of his coffin.
 */
describe('Hazeel Cult, for Hazeel', () => {
    const PLAY = 1_200_000;
    const IN_THE_HOUSE = [2566, 3270] as const;
    const CELLAR = { x: 2570, y: 3267 };
    const WALL = { x: 2572, y: 3270 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (): Promise<number> => (await player.varp(223)).value >>> 0;
    const at = async () => [stageOf(walker.me), await varp()];
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Hazeel Cult');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 224, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2566, y: 3264 },
            skills: { defence: 70, hitpoints: 70 },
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
        'joins the cult at Clivet’s word, and has the raft lie still while no valve is right',
        async () => {
            await walker.go(...IN_THE_HOUSE, 1);
            await walker.talk('Ceril Carnillean', ["What's wrong?", "Yes, of course, I'd be happy to help."]);
            await goesToCave(walker);
            await boardsRaft(walker, 2567, 9679);
            expect(ticksOf(journal, 'line', 'The current is flowing against the raft. It will not move.')).toHaveLength(1);
            const joined = said(await walker.talk('Clivet', ['What do you mean?', 'So what would I have to do?', 'Ok, count me in.']));
            expect(joined).toContain('Killing one of the Carnillean household should be sufficient proof');
            expect(joined).toContain('Here. Take this poison.');
            expect([walker.count(POISON), ...(await at())]).toEqual([1, Stage.tookSide, 4]);
            expect(said(await walker.talk('Clivet'))).toContain('poison their meal to prove your loyalty.');
        },
        PLAY,
    );

    it(
        'pours the poison into the soup, of which the dog dies, and finds the key beside it',
        async () => {
            await leavesCave(walker);
            await walker.go(...IN_THE_HOUSE, 1);
            expect(said(await walker.talk('Henryeta Carnillean'))).toContain("Humph. You really are useless aren't you?");
            await walker.climb('Climb-down', CELLAR);
            expect(said(await walker.useOn(POISON, 'Range', 'object'))).toContain('The poison dissolves into the soup.');
            expect([walker.count(POISON), ...(await at())]).toEqual([0, Stage.pouredPoison, 5]);
            expect(said(await walker.use(2858, 'Search'))).toContain('you find an old rusty key.');
            expect(walker.count(CHEST_KEY)).toBe(1);
            await walker.climb('Climb-up', { x: 2570, y: 9667 });
            expect(said(await walker.talk('Ceril Carnillean'))).toContain('Your DOG got poisoned???');
            expect(said(await walker.talk('Henryeta Carnillean'))).toContain('slaughtered my precious Scruffy!');
        },
        PLAY,
    );

    it(
        'has the amulet, and comes to the hideout once every valve is right',
        async () => {
            await goesToCave(walker);
            expect(said(await walker.talk('Clivet'))).toContain('Wear this amulet; it is called The Sign Of Hazeel.');
            expect(walker.count(MARK)).toBe(1);
            expect(await page()).toContain('in the directions shown by the');
            await leavesCave(walker);
            await turnsValvesRight(walker);
            await goesToCave(walker);
            expect(said(await boardsRaft(walker, 2567, 9679))).toContain('the end of the sewer passage.');
            await walker.go(2607, 9672, 1);
            expect(said(await walker.talk('Alomone'))).toContain('Go back to the mansion, and assist us in finding this enchantment');
            expect(await at()).toEqual([Stage.didTask, 6]);
        },
        PLAY,
    );

    it(
        'finds the scroll behind the wall that turns',
        async () => {
            await walker.go(2606, 9691, 1);
            await boardsRaft(walker, 2606, 9693);
            await leavesCave(walker);
            await walker.go(...IN_THE_HOUSE, 1);
            await walker.climb('Climb-up', { x: 2568, y: 3268 });
            await walker.go(WALL.x, WALL.y);
            await walker.use('Wall', 'Knock-at', { near: WALL });
            expect(ticksOf(journal, 'line', 'You find a secret passageway.')).toHaveLength(1);
            expect(walker.at.y).toBe(3271);
            await walker.climb('Climb-up', { x: 2573, y: 3271 });
            const chest = { x: 2571, y: 3269 };
            await walker.use('Chest', 'Open', { near: chest });
            expect(ticksOf(journal, 'line', 'This chest is locked shut.')).toHaveLength(1);
            await walker.useOn(CHEST_KEY, 'Chest', 'object', { near: chest });
            expect(said(await walker.use('Chest', 'Search', { near: chest }))).toContain('you find the Scroll of Hazeel.');
            expect([walker.count(SCROLL), ...(await at())]).toEqual([1, Stage.gaveOrFound, 7]);
            await walker.climb('Climb-down', { x: 2573, y: 3271 });
            await walker.use('Wall', 'Knock-at', { near: WALL });
            expect(walker.at.y).toBe(3270);
        },
        PLAY,
    );

    it(
        'sees Lord Hazeel rise, and is paid in ancient coins',
        async () => {
            await walker.climb('Climb-down', { x: 2568, y: 3268 });
            await goesToCave(walker);
            await boardsRaft(walker, 2567, 9679);
            await walker.go(2607, 9672, 1);
            const { thieving } = walker.me.skills;
            const before = thieving.exp;
            // Where nobody could see Hazeel for him: of two on one tile the client draws one
            const alomone = scene.world.findNpcsByKey(ALOMONE)[0];
            alomone.teleport(new Position(2607, 9669, 0));
            alomone.haltRandomMovement();
            await walker.step();
            // In the coffin first, and before it three ticks later: from where he is set, and from where the movement leaves him
            const ways: { tick: number; at: number[] }[] = [];
            const spawns = scene.world.spawnNpc.bind(scene.world);
            scene.world.spawnNpc = async (...args) => {
                const npc = await spawns(...args);
                if (npc.key === HAZEEL) {
                    const note = ({ x, y }: { x: number; y: number }) => ways.push({ tick: scene.world.currentTick, at: [x, y] });
                    note(npc.position);
                    const teleports = npc.teleport.bind(npc);
                    npc.teleport = to => {
                        teleports(to);
                        note(to);
                    };
                }
                return npc;
            };
            // Heard to the end of his words and no longer: the script holds the player through all that follows
            const ritual = await walker.talk('Alomone', [], 'Talk-to', 0);
            expect(said(ritual)).toContain('Yep. Got it right here.');
            for (let tick = 0; tick < 6 && ways.length < 2; tick++) {
                await walker.step();
            }
            expect(ways.map(({ at }) => at)).toEqual([
                [2607, 9668],
                [2607, 9669],
            ]);
            expect(ways[1].tick - ways[0].tick).toBe(3);
            const [hazeel] = scene.world.findNpcsByKey(HAZEEL);
            const onHisTile = () => [
                ...scene.world
                    .findNearbyNpcs(hazeel.position, 1)
                    .filter(npc => npc !== hazeel)
                    .map(({ key }) => key),
                ...(walker.me.position.equals(hazeel.position) ? ['the player'] : []),
            ];
            expect(onHisTile()).toEqual([]);
            const words = [...ritual];
            for (let tick = 0; tick < 200 && !isDone(walker.me); tick++) {
                words.push(...(await walker.outcome([], 1)));
                expect(onHisTile()).toEqual([]);
            }
            // Once, in the film's words
            expect(words.filter(line => line.includes('As Alomone finishes'))).toEqual([
                expect.stringContaining('finishes reading the scroll you hear a shrill scream'),
            ]);
            expect(said(words)).toContain('Hazeel turns to look at you directly.');
            expect(said(words)).toContain('The cultists let out a mighty cheer');
            await walker.step(2);
            expect([hazeel.exists, walker.count(SCROLL), walker.count(COINS), thieving.exp - before]).toEqual([false, 0, 2000, 1500]);
            expect(said(await walker.screen())).toContain('2000 Coins');
            await walker.closeScreen();
            expect(await varp()).toBe(9);
            expect(said(await walker.talk('Hazeel Cultist'))).toContain('I bow before you in honour');
            expect(await page()).toContain('helped perform the revivification of Hazeel.');
        },
        PLAY,
    );
});
