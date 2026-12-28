import { gameId } from '@engine/config/item-keys';
import { turnClock } from '@engine/world/actor/tick-queue';
import { SHED, Stage, isDone, stageOf } from '@plugins/quests/witchs-house/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Witch's House from the boy's sobs to his thanks, on foot and by the client: the key under the plant, the cellar's gates bare-handed and gloved,
 * the magnet, the mouse and the back door, Nora's eye and her curse, the fountain, the shed with its four monsters, and the ball.
 */
describe("Witch's House", () => {
    const PLAY = 900_000;
    const BOY = 'Boy';
    const OUTSIDE = { x: 2929, y: 3456, level: 0 };
    const PORCH = [2902, 3466] as const;
    const Sound = { curse: 127, curseHits: 126, spiderComes: 537, bearComes: 300, wolfComes: 2181, gate: 71 } as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const varp = async (): Promise<number> => (await player.varp(226)).value >>> 0;
    const nora = () => scene.world.findNpcsByKey('rs:nora_t_hagg')[0];
    /** The two ways beside her row, from the house to the shed and on to the fountain, by the hedges that hide whoever stands behind them. */
    const SOUTH_WAY = [2901, 2908, 2916, 2924, 2931].map(x => [x, 3460] as const);
    const NORTH_WAY = [2927, 2920, 2914].map(x => [x, 3466] as const);
    const TO_SHED = [...SOUTH_WAY, [2933, 3463] as const];
    const TO_FOUNTAIN = [...NORTH_WAY, [2908, 3471] as const];
    /** She sees three tiles, and walks on while the player goes from one hedge to the next. */
    const WELL_AWAY = 8;
    const waitsForNora = async (isAway: (x: number) => boolean): Promise<void> => {
        for (let tick = 0; tick < 200 && !isAway(nora().position.x); tick++) {
            await walker.step();
        }
        expect(isAway(nora().position.x)).toBe(true);
    };
    /** From hedge to hedge, each time she is far enough from the way between two of them. */
    const sneaks = async (way: (readonly [number, number])[]): Promise<void> => {
        for (const [x, y] of way) {
            const [west, east] = [Math.min(x, walker.at.x), Math.max(x, walker.at.x)];
            await waitsForNora(at => at < west - WELL_AWAY || at > east + WELL_AWAY);
            await walker.go(x, y);
        }
    };

    /** The sounds the player is sent at a tile, from now on. */
    const hearsPlaces = () => {
        const placed: { tick: number; id: number; x: number; y: number; delay: number }[] = [];
        const { outgoingPackets } = walker.me;
        const plays = outgoingPackets.playSoundAtPosition.bind(outgoingPackets);
        outgoingPackets.playSoundAtPosition = (id, x, y, times, radius, delay = 0) => {
            placed.push({ tick: walker.me.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1), id, x, y, delay });
            plays(id, x, y, times, radius, delay);
        };
        return () => placed;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 226, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2928, y: 3454 },
            skills: { attack: 90, strength: 90, defence: 90, hitpoints: 99 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: { itemId: gameId('rs:rune_scimitar'), amount: 1 } },
            inventory: ['rs:leather_gloves', 'rs:cheese', 'rs:cheese', 'rs:cheese'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'finds the door shut without its key, and would be rude before the boy has asked',
        async () => {
            await walker.go(2899, 3473);
            await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } });
            expect(heard('The door is locked.')).toHaveLength(1);
            expect(said(await walker.use('Potted plant', 'Look-under'))).toContain('You find a key hidden under the flower pot.');
            await walker.use('Potted plant', 'Look-under');
            expect(heard("You don't find anything interesting.")).toHaveLength(1);
            await walker.go(2899, 3473);
            const rude = said(await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } }));
            expect(rude).toContain('It would be rude to break into this house.');
            expect(walker.at.x).toBeLessThanOrEqual(2900);
        },
        PLAY,
    );

    it(
        'is asked by the boy for his ball',
        async () => {
            await walker.go(2928, 3455, 1);
            const asked = said(await walker.talk(BOY, ["What's the matter?", "Ok, I'll see what I can do."]));
            expect(asked).toContain('The boy sobs.');
            expect(asked).toContain('Thanks mister!');
            expect([stage(), await varp()]).toEqual([1, 1]);
            expect(said(await walker.talk(BOY))).toContain("Well, it's in the shed in that garden.");
        },
        PLAY,
    );

    it(
        'goes into the house and the cellar, and gets the magnet with gloves on',
        async () => {
            await walker.go(2899, 3473);
            await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } });
            expect(walker.at).toEqual({ x: 2901, y: 3473, level: 0 });
            await walker.climb('Climb-down', { x: 2907, y: 3476 });
            await walker.go(2903, 9874);
            const { level } = walker.me.skills.hitpoints;
            journal.splice(0);
            const shock = said(await walker.use('Gate', 'Open', { near: { x: 2902, y: 9874 } }));
            expect(shock).toContain('As your bare hands touch the gate you feel a shock.');
            await walker.step(2);
            expect(journal.filter(({ what }) => what === 'hurt').map(({ detail }) => detail)).toEqual([Math.floor(level / 10) + 1]);
            expect(walker.at.x).toBe(2903);
            await walker.item('rs:leather_gloves', 'Wear');
            await walker.step(2);
            journal.splice(0);
            await walker.use('Gate', 'Open', { near: { x: 2902, y: 9874 } });
            expect([walker.at.x, ticksOf(journal, 'sound', Sound.gate).length]).toEqual([2902, 1]);
            await walker.use('Cupboard', 'Open', { near: { x: 2898, y: 9873 } });
            expect(said(await walker.use('Cupboard', 'Search', { near: { x: 2898, y: 9873 } }))).toContain(
                'You find a magnet in the cupboard.',
            );
            expect([stage(), walker.count('rs:magnet')]).toEqual([Stage.foundMagnet, 1]);
            await walker.use('Gate', 'Open', { near: { x: 2902, y: 9874 } });
            expect(walker.at.x).toBe(2903);
            await walker.climb('Climb-up', { x: 2907, y: 9876 });
        },
        PLAY,
    );

    it(
        'opens the back door by the mouse',
        async () => {
            await walker.go(...PORCH);
            const shut = said(await walker.use('Door', 'Open', { near: { x: 2901, y: 3465 } }));
            expect(shut).toContain("I can't see any kind of lock or handle to open this door...");
            await walker.item('rs:cheese', 'Drop');
            expect(said(await walker.outcome([], 3))).toContain('A mouse runs out of a hole.');
            expect(walker.count('rs:cheese')).toBe(2);
            const opened = said(await walker.useOn('rs:magnet', 'Mouse', 'npc'));
            expect(opened).toContain('There is a strange whirring noise from above the door frame.');
            expect([stage(), walker.count('rs:magnet')]).toEqual([Stage.unlockedBackDoor, 0]);
            expect(await walker.seen('Mouse', 'npc')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'is caught by Nora and has the door to open again, until the diary is read',
        async () => {
            await waitsForNora(x => x > 2915);
            await walker.use('Door', 'Open', { near: { x: 2901, y: 3465 } });
            expect(walker.at.y).toBeLessThanOrEqual(3465);
            // Behind plants, and no hedge
            await walker.go(2905, 3460);
            journal.splice(0);
            const cast = hearsPlaces();
            for (let tick = 0; tick < 120 && !ticksOf(journal, 'graphic', 110).length; tick++) {
                await walker.step();
            }
            const [cursed] = ticksOf(journal, 'graphic', 110);
            const { x, y } = walker.at;
            expect(cast().filter(({ id }) => id === Sound.curse)).toEqual([expect.objectContaining({ tick: cursed, delay: 0 })]);
            expect(cast().filter(({ id }) => id === Sound.curseHits)).toEqual([{ tick: cursed, id: Sound.curseHits, x, y, delay: 100 }]);
            await walker.step(6);
            expect([walker.at, stage()]).toEqual([OUTSIDE, Stage.started]);

            // The magnet once more, and this time the diary read upstairs
            walker.me.giveItem({ itemId: gameId('rs:magnet'), amount: 1 });
            walker.me.setQuestProgress('rs:witchs_house', Stage.foundMagnet);
            await walker.go(2899, 3473);
            await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } });
            await walker.go(...PORCH);
            await walker.useOn('rs:cheese', 2870, 'object', { near: { x: 2903, y: 3466 } });
            await walker.useOn('rs:magnet', 'Mouse', 'npc');
            await walker.go(2905, 3472);
            await walker.use('Staircase', 'Walk-up');
            expect(walker.at.level).toBe(1);
            await walker.take('rs:diary');
            await walker.item('rs:diary', 'Read');
            await walker.step(2);
            const read = (await walker.screen()).join(' ');
            await walker.closeScreen();
            expect(read).toContain('Experiment is growing larger daily.');
            // The fourth begins an opening of its own
            expect(read).not.toContain('Sausages for dinner tonight!');
            expect([stage(), await varp()]).toEqual([Stage.readDiary, 5]);
        },
        PLAY,
    );

    it(
        'finds the key in the fountain and kills the four that guard the ball',
        async () => {
            await walker.use('Staircase', 'Walk-down');
            await walker.go(...PORCH);
            await walker.use('Door', 'Open', { near: { x: 2901, y: 3465 } });
            await sneaks([...TO_SHED, ...TO_FOUNTAIN]);
            expect(said(await walker.use('Fountain', 'Check'))).toContain('Inside it you find a small key.');
            await sneaks([...NORTH_WAY].reverse());
            await sneaks([[2933, 3463]]);
            await walker.use('Door', 'Open', { near: { x: 2934, y: 3463 } });
            expect(heard('The shed door is locked.').length).toBeGreaterThan(0);
            await walker.useOn('rs:key:2411', 'Door', 'object', { near: { x: 2934, y: 3463 } });
            expect(walker.at.x).toBeGreaterThanOrEqual(SHED.x);

            const takesBall = async (): Promise<void> => {
                const lies = (await player.look(10)).groundItems.find(({ id }) => id === gameId('rs:ball'))!;
                await player.click(lies.ref, 'Take');
                await walker.outcome([], 3);
            };
            journal.splice(0);
            // From the first on: the player strikes back unasked, and the forms change while the scene still waits
            const comes = hearsPlaces();
            // By the world's clock: the journal goes by the player's, who has not had their turn yet as a monster strikes
            const blows: { tick: number; id: number }[] = [];
            const comings: { tick: number; id: number }[] = [];
            const { outgoingPackets } = walker.me;
            const playSound = outgoingPackets.playSound.bind(outgoingPackets);
            const playSoundAtPosition = outgoingPackets.playSoundAtPosition.bind(outgoingPackets);
            outgoingPackets.playSoundAtPosition = (id, ...rest) => {
                comings.push({ tick: scene.world.currentTick, id });
                playSoundAtPosition(id, ...rest);
            };
            outgoingPackets.playSound = (sound, ...rest) => {
                blows.push({ tick: scene.world.currentTick, id: Number(sound) });
                playSound(sound, ...rest);
            };
            await takesBall();
            expect(heard('A shapeshifter appears, and knocks you back from the ball!')).toHaveLength(1);
            await walker.step(5);
            expect(walker.me.skills.attack.level).toBe(90);
            await takesBall();
            expect(heard('The shapeshifter glares at you. You feel slightly weakened.')).toHaveLength(1);
            expect(walker.me.skills.attack.level).toBeLessThan(90);
            const TURNS = ['into a spider!', 'into a bear!', 'into a wolf!'];
            for (let tick = 0; tick < 900 && stage() < Stage.beatExperiment; tick++) {
                walker.me.skills.hitpoints.level = 99;
                if (tick % 6 === 0) {
                    const foe = await walker.seen(/^witche?s'? experiment/i, 'npc', { option: 'Attack' });
                    if (foe) {
                        await player.click(foe.ref, 'Attack').catch(() => undefined);
                    }
                }
                await walker.step();
            }
            expect(TURNS.map(turn => heard(`The shapeshifter turns ${turn}`).length)).toEqual([1, 1, 1]);
            const forms: number[] = [Sound.spiderComes, Sound.bearComes, Sound.wolfComes];
            expect(comes().filter(({ id, x, y }) => forms.includes(id) && x === 2935 && y === 3462)).toEqual(
                forms.map((id, nth) => ({ tick: heard(`The shapeshifter turns ${TURNS[nth]}`)[0], id, x: 2935, y: 3462, delay: 0 })),
            );
            // And the first blow, which sounds alike with the first two, in the tick after
            for (const { id, tick } of comings.filter(({ id }) => id === Sound.spiderComes || id === Sound.bearComes)) {
                expect(blows.filter(blow => blow.id === id)[0].tick).toBe(tick + 1);
            }
            expect(heard('You finally kill the shapeshifter once and for all.')).toHaveLength(1);
            expect([stage(), await varp()]).toEqual([Stage.beatExperiment, 6]);
            await takesBall();
            await walker.step(3);
            expect(walker.count('rs:ball')).toBe(1);
        },
        PLAY,
    );

    it(
        'brings the ball back to the boy, and has no more business in the house',
        async () => {
            await walker.go(2934, 3463);
            await waitsForNora(x => x < 2920);
            await walker.use('Door', 'Open', { near: { x: 2934, y: 3463 } });
            expect(walker.at.x).toBe(2933);
            await sneaks([...SOUTH_WAY].reverse());
            await walker.use('Door', 'Open', { near: { x: 2901, y: 3465 } });
            await walker.go(2901, 3473);
            await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } });
            expect([walker.at, walker.count('rs:ball')]).toEqual([{ x: 2900, y: 3473, level: 0 }, 1]);
            await walker.go(2928, 3455, 1);
            const before = walker.me.skills.hitpoints.exp;
            const thanked = said(await walker.talk(BOY));
            expect(thanked).toContain('It was MUCH harder than I thought it would be.');
            expect([isDone(walker.me), walker.count('rs:ball'), walker.me.skills.hitpoints.exp - before]).toEqual([true, 0, 6325]);
            expect(said(await walker.screen())).toContain("You have completed the Witches' House Quest!");
            await walker.closeScreen();
            expect(await varp()).toBe(7);
            expect(said(await walker.talk(BOY))).toContain('Thank you for getting my ball back!');
            await walker.go(2899, 3473);
            const rude = said(await walker.use('Door', 'Open', { near: { x: 2900, y: 3473 } }));
            expect(rude).toContain('It would be rude to break into this house.');
        },
        PLAY,
    );
});
