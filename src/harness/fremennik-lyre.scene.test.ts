import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { QUEST_ID, takesOn } from '@plugins/quests/the-fremennik-trials/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** The lyre anywhere but on the stage: a plain one, the blessed one's scale, a step in the middle of it, and the way home to Rellekka, by Lost City 289's ticks. */
describe("The Fremennik Trials' lyre, away from the stage", () => {
    const PLAY = 300_000;
    const Seq = { READY: 1318, PLAYS: 1321, ONCE: 1320, SPELL: 714 };
    const Jingle = { OPENING: 165, REFRAIN: 164, TUNED: 163 };
    const AWAY = { x: 2676, y: 3640 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const first = (what: Entry['what'], detail?: number | string): number => ticksOf(journal, what, detail)[0];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1321, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { ...AWAY, level: 0 }, inventory: ['rs:lyre', 'rs:enchanted_lyre'].map(gameId) });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);
    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is nothing to whoever has a plain one',
        async () => {
            await walker.item('rs:lyre', 'Play');
            expect((await walker.outcome()).join(' ')).toContain("I really wouldn't know where to begin playing anything on this...");
        },
        PLAY,
    );

    it(
        'gives a scale, blessed, and stays blessed',
        async () => {
            self().setQuestProgress(QUEST_ID, 1);
            takesOn(self(), 'olaf');
            journal.splice(0);
            await walker.item('rs:enchanted_lyre', 'Play');
            await time.advance(26);
            const from = first('gesture', Seq.READY);
            expect(ticksOf(journal, 'gesture', Seq.PLAYS).map(each => each - from)).toEqual([1, 5, 9, 13]);
            expect([first('gesture', Seq.ONCE) - from, first('line', 'Your lyre is perfectly tuned.') - from]).toEqual([16, 19]);
            expect(ticksOf(journal, 'jingle', Jingle.OPENING)).toHaveLength(1);
            expect(ticksOf(journal, 'jingle', Jingle.REFRAIN)).toHaveLength(3);
            expect(ticksOf(journal, 'jingle', Jingle.TUNED)).toHaveLength(1);
            expect(walker.count('rs:enchanted_lyre')).toBe(1);
        },
        PLAY,
    );

    it(
        'is broken off by a step',
        async () => {
            journal.splice(0);
            await walker.item('rs:enchanted_lyre', 'Play');
            await time.advance(3);
            await player.walkTo(AWAY.x + 3, AWAY.y);
            await time.advance(24);
            expect(ticksOf(journal, 'gesture', Seq.PLAYS).length).toBeLessThan(4);
            expect(ticksOf(journal, 'line', 'Your lyre is perfectly tuned.')).toEqual([]);
        },
        PLAY,
    );

    it(
        'takes a Fremennik home, a charge less each time, till it is a plain one',
        async () => {
            self().setQuestProgress(QUEST_ID, 'complete');
            self().inventory.clear();
            self().giveItem('rs:enchanted_lyre_2');
            for (const left of ['rs:enchanted_lyre_1', 'rs:lyre']) {
                self().teleport(new Position(2743, 3478, 0));
                await time.advance(4);
                journal.splice(0);
                await walker.item(left === 'rs:lyre' ? 'rs:enchanted_lyre_1' : 'rs:enchanted_lyre_2', 'Play');
                await time.advance(12);
                expect(first('gesture', Seq.SPELL) - first('gesture', Seq.ONCE)).toBe(3);
                expect(Math.max(Math.abs(walker.at.x - 2662), Math.abs(walker.at.y - 3644))).toBeLessThanOrEqual(2);
                expect(ticksOf(journal, 'line', 'Your lyre teleports you to Rellekka.')).toHaveLength(1);
                expect(walker.count(left)).toBe(1);
            }
        },
        PLAY,
    );
});
