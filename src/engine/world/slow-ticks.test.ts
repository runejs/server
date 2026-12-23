import type { Actor } from '@engine/world/actor/actor';
import { SlowTicks } from './slow-ticks';

describe('the log of slow ticks', () => {
    let clock: number;
    let lines: string[];
    let slowTicks: SlowTicks;
    const player = { type: 'player', username: 'ann', position: { x: 3222, y: 3218, level: 0 } } as unknown as Actor;
    const rat = { type: 'npc', key: 'rs:rat', position: { x: 3230, y: 3220, level: 0 } } as unknown as Actor;
    const spend = (ms: number) => (): void => void (clock += ms);
    /** A tick in which the rat and the player each take their turn. */
    const play = (tick: number, ratMs: number, playerMs: number): void => {
        slowTicks.start(tick);
        slowTicks.stage('turns of 1 NPCs');
        slowTicks.time(rat, () => 'walking', spend(ratMs));
        slowTicks.stage('turns of 1 players');
        slowTicks.time(player, () => 'setting out for NPC rs:skeleton at 3096,9867,0', spend(playerMs));
        slowTicks.stage('after the turns');
        slowTicks.end(tick);
    };

    beforeEach(() => {
        clock = 0;
        lines = [];
        slowTicks = new SlowTicks(
            line => lines.push(line),
            () => clock,
        );
    });

    it('says nothing of a tick within a second', () => {
        play(1, 300, 699);
        expect(lines).toEqual([]);
    });

    it('tells of a longer one where its time went, and who took the most', () => {
        play(7, 12, 4600);
        expect(lines).toEqual([
            'Tick 7 took 4612 ms: turns of 1 NPCs 12, turns of 1 players 4600, after the turns 0. ' +
                'The longest piece: 4600 ms, player ann at 3222,3218,0, setting out for NPC rs:skeleton at 3096,9867,0.',
        ]);
    });

    it('writes one line a minute, and how many it left out', () => {
        for (let tick = 0; tick <= 100; tick++) {
            play(tick, 0, 1500);
        }
        expect(lines).toHaveLength(2);
        expect(lines[1]).toMatch(/^Tick 100 took 1500 ms.* 99 more slow ticks were not written down since the last line\.$/);
    });

    it('tells of a click that held everyone up between ticks', () => {
        play(1, 0, 0);
        slowTicks.time(player, () => 'setting out for object 1', spend(2000));
        play(2, 0, 0);
        expect(lines).toEqual(['Before tick 2, one piece of work took 2000 ms: player ann at 3222,3218,0, setting out for object 1.']);
    });

    it('passes on what the work gives or throws', () => {
        expect(
            slowTicks.time(
                rat,
                () => '',
                () => 5,
            ),
        ).toBe(5);
        const failing = () => {
            throw new Error('no');
        };
        expect(() => slowTicks.time(rat, () => '', failing)).toThrow('no');
    });
});
