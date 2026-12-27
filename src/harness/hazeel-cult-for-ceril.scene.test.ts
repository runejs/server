import { gameId } from '@engine/config/item-keys';
import { ALOMONE, ARMOUR, COINS, JONES, Stage, isDone, stageOf } from '@plugins/quests/hazeel-cult/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { boardsRaft, goesToCave, leavesCave, turnsValvesRight } from './util/sewer-raft';
import { Walker } from './util/walker/walker';

/**
 * Hazeel Cult for Sir Ceril, on foot and by the client: Clivet refused, the five valves and the raft, Alomone and the armour he has on him, five
 * coins for a slander, and what the cupboard upstairs has.
 */
describe('Hazeel Cult, for Ceril', () => {
    const PLAY = 1_200_000;
    const IN_THE_HOUSE = [2566, 3270] as const;
    const STAIRS = { x: 2568, y: 3268 };
    const CUPBOARD = { x: 2573, y: 3267 };
    const CERIL = 'Ceril Carnillean';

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
        scene = await Scene.create({ seed: 223, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2566, y: 3264 },
            skills: { attack: 60, strength: 60, defence: 70, hitpoints: 70 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: { itemId: gameId('rs:rune_scimitar'), amount: 1 } },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked by Sir Ceril to bring his armour back',
        async () => {
            await walker.go(...IN_THE_HOUSE, 1);
            const asked = said(await walker.talk(CERIL, ["What's wrong?", "Yes, of course, I'd be happy to help."]));
            expect(asked).toContain('Blooming, thieving, weirdo cultists!');
            expect(asked).toContain("He's been great - cooks an excellent broth!");
            expect(await at()).toEqual([Stage.started, 2]);
            expect(said(await walker.talk('Butler Jones', ['How long have you worked here?']))).toContain('not as innocent or noble');
            expect(said(await walker.talk('Philipe Carnillean'))).toContain('Can I watch?');
        },
        PLAY,
    );

    it(
        'turns the valves, and refuses Clivet, who is gone by the raft',
        async () => {
            await turnsValvesRight(walker);
            journal.splice(0);
            await goesToCave(walker);
            // As recorded (OSRS 1694 t6868 to t6871): the crawl two ticks after the last step, and in a tick later
            const [crawls] = ticksOf(journal, 'gesture', 2796);
            const steps = journal.filter(({ what, tick }) => what === 'step' && tick < crawls);
            expect([crawls - steps.at(-1)!.tick, ticksOf(journal, 'sound', 2454)]).toEqual([2, [crawls]]);
            expect(ticksOf(journal, 'gesture', -1)).toContain(crawls + 1);
            const refused = said(await walker.talk('Clivet', ['What do you mean?', "You're crazy, I'd never help you."]));
            expect(refused).toContain('Well then friend, perhaps I can offer you a different job then?');
            expect(refused).toContain('The man jumps onto the raft and pushes off down into the sewer system.');
            expect(ticksOf(journal, 'line', "Clivet: You'll never find us...")).toHaveLength(1);
            await walker.step(2);
            expect(await walker.seen('Clivet', 'npc')).toBeUndefined();
            expect(await at()).toEqual([Stage.tookSide, 4]);
            expect(await page()).toContain('he jumped onto a raft and headed');
        },
        PLAY,
    );

    it(
        'comes to the hideout by the raft, and takes the armour from Alomone',
        async () => {
            journal.splice(0);
            const fades: { tick: number; animation: number }[] = [];
            const { outgoingPackets, tickQueue } = walker.me;
            const animate = outgoingPackets.playWidgetAnimation.bind(outgoingPackets);
            outgoingPackets.playWidgetAnimation = (widget, child, animation) => {
                fades.push({ tick: tickQueue.currentTick, animation });
                return animate(widget, child, animation);
            };
            expect(said(await boardsRaft(walker, 2567, 9679))).toContain('past the islands until it reaches the end');
            expect(walker.at).toEqual({ x: 2606, y: 9692, level: 0 });
            // As recorded (OSRS 1694 t6567 to t6573): two ticks after the last step the drain and the dark, there three on, light on the fourth
            const [drains] = ticksOf(journal, 'sound', 2372);
            const steps = journal.filter(({ what }) => what === 'step').map(({ tick }) => tick - drains);
            expect(steps.slice(-2)).toEqual([-2, 3]);
            expect(fades.map(({ tick, animation }) => [tick - drains, animation])).toEqual([
                [0, 1377],
                [4, 1378],
            ]);
            outgoingPackets.playWidgetAnimation = animate;
            await walker.go(2607, 9672, 1);
            const threatened = said(await walker.talk('Alomone'));
            expect(threatened).toContain("Well you won't live long enough to tell anyone! DIE!!!");
            const alomone = scene.world.findNpcsByKey(ALOMONE)[0];
            await walker.fight('Alomone');
            expect(alomone.exists).toBe(false);
            await walker.step(2);
            expect(await at()).toEqual([Stage.didTask, 6]);
            await walker.take(ARMOUR, 10);
            expect(walker.count(ARMOUR)).toBe(1);
        },
        PLAY,
    );

    it(
        'gives it back upstairs, and is paid five coins for speaking ill of Jones',
        async () => {
            await walker.go(2606, 9691, 1);
            expect(said(await boardsRaft(walker, 2606, 9693))).toContain('back to the cave entrance');
            await leavesCave(walker);
            await walker.go(...IN_THE_HOUSE, 1);
            expect(said(await walker.talk(CERIL))).toContain('Come with me upstairs!');
            expect(walker.count(ARMOUR)).toBe(1);
            await walker.climb('Climb-up', STAIRS);
            await walker.go(2573, 3269, 1);
            journal.splice(0);
            const slandered = said(await walker.talk(CERIL));
            expect(slandered).toContain("It wasn't me m'lud. I am, as you know, a loyal servant.");
            expect(slandered).toContain('Sir Ceril gives you 5 gold. Sir Ceril gives Jones 1995 gold.');
            expect(slandered).toContain('Jones smirks at you.');
            await walker.step(2);
            expect([walker.count(ARMOUR), walker.count(COINS), ...(await at())]).toEqual([0, 5, Stage.gaveOrFound, 7]);
            const mock = said(await walker.screen());
            expect(mock).toContain('You have... kind of... completed the Hazeel Cult Quest!');
            expect(mock).toContain('coins.');
            expect(ticksOf(journal, 'jingle')).toHaveLength(1);
            await walker.closeScreen();
            expect(await page()).toContain('I have to find some evidence linking Butler Jones to the');
        },
        PLAY,
    );

    it(
        'finds the proof in the cupboard, and sees Jones led away',
        async () => {
            const { thieving } = walker.me.skills;
            const before = thieving.exp;
            await walker.go(2573, 3269, 1);
            const upstairs = scene.world.findNpcsByKey(JONES).find(({ position }) => position.level === 1)!;
            await walker.use('Cupboard', 'Open', { near: CUPBOARD });
            const proof = said(await walker.use('Cupboard', 'Search', { near: CUPBOARD }));
            expect(proof).toContain('You find a bottle of poison and a mysterious amulet.');
            expect(proof).toContain('A Guard rushes into the house.');
            expect(proof).toContain("There'll be no revenge where YOU'RE going - Port Sarim Jail.");
            expect(proof).toContain('Feel free to stop by anytime adventurer!');
            await walker.step(2);
            expect([isDone(walker.me), walker.count(COINS), thieving.exp - before, upstairs.exists]).toEqual([true, 2005, 1500, false]);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Hazeel Cult Quest!');
            expect(scroll).toContain('1500 Thieving XP');
            await walker.closeScreen();
            expect(await varp()).toBe(9);
            expect(said(await walker.talk(CERIL))).toContain("And that 2000 gold didn't hurt either.");
            expect(await page()).toContain('My name was cleared');
        },
        PLAY,
    );
});
