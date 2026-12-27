import { gameId } from '@engine/config/item-keys';
import { isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { SentToPlayer } from './util/sent';
import { expectServerError } from './util/server-errors';
import { Walker } from './util/walker/walker';

/**
 * Haunted Mine from the key on its crate to the crystals: Treus Dayth's coming, his fight, and the end, against OSRS recording 1768 (t5910
 * to 6105) and the film of 12 October 2006 (7Y4lFp9fcSk). What must be so: plans/server/review/haunted-mine-should-be-so.md, 28 to 43.
 */
describe('Haunted Mine: Treus Dayth, and the crystals', () => {
    const PLAY = 900_000;
    const STAGE_VARP = 382;
    const DAYTH = 'rs:treus_dayth';
    const KEY = { x: 2788, y: 4455 };
    const Sound = {
        slips: 432,
        rises: 1595,
        firstCrane: 1594,
        crane: 1608,
        cart: 1602,
        pickaxe: 1611,
        back: 1601,
        fades: 1598,
        falls: 1597,
        hurt: 1599,
        cut: 3220,
    } as const;
    const CALLS = [Sound.crane, Sound.cart, Sound.pickaxe] as number[];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    let sent: SentToPlayer;

    const stage = async () => (await player.varp(STAGE_VARP)).value;
    const heard = (line: string): boolean => ticksOf(journal, 'line', line).length > 0;
    const his = () => scene.world.npcList.find(npc => npc?.exists && ['rs:treus_dayth', 'rs:ghost:1541'].includes(npc.key));
    const takeKey = () => walker.useNpc('Innocent looking key', 'Take', { near: KEY });
    const whole = () => walker.me.skills.setHitpoints(99);
    const since = (tick: number, ids: number[]) =>
        sent.sounds.filter(({ id, tick: at }) => ids.includes(id) && at >= tick).map(({ tick: at }) => at - tick);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1540, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 2811, y: 4454 },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, crafting: 35 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            quests: { 'rs:haunted_mine': 7 },
            inventory: ['rs:chisel', 'rs:ball_of_wool'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'has the key slip away, and him come, as recorded',
        async () => {
            await walker.go(2788, 4454, 0);
            sent.cameras.splice(0);
            const said = await takeKey();
            expect(said).toEqual([
                'Harness What the... ?',
                "You hear a disembodied voice laughing at you....Poor puny mortal. I'm going to have fun with you.",
            ]);
            const views = sent.cameras.map(({ tick, kind, x, y, height, base, scale }) => ({
                tick,
                view: [kind, x, y, height, base, scale],
            }));
            const slipped = views[0].tick;
            const rose = views[2].tick;
            // t5910 to 5914, and t5917 to 5924
            expect(views.map(({ tick, view }, at) => [tick - (at < 2 ? slipped : rose), ...view])).toEqual([
                [0, 'move', 2792, 4456, 400, 0, 100],
                [0, 'look', 2788, 4455, 80, 0, 100],
                [0, 'move', 2788, 4454, 400, 0, 100],
                [0, 'look', 2788, 4458, 80, 0, 100],
                [2, 'look', 2788, 4455, 80, 1, 50],
                [2, 'move', 2782, 4455, 800, 1, 50],
            ]);
            expect(sent.cameraResets.slice(-2).map((tick, at) => tick - (at ? rose : slipped))).toEqual([4, 7]);
            expect(since(slipped, [Sound.slips])).toEqual([0]);
            expect(since(rose, [Sound.rises])).toEqual([0]);
            expect(since(rose, [Sound.firstCrane])).toEqual([4]);
            expect(await stage()).toBe(8);
            // He is back at t5929, and calls for the first time at t5934
            while (scene.world.currentTick < rose + 19) {
                await walker.step();
            }
            expect(since(rose, [Sound.back])[0]).toBe(12);
            expect(since(rose, CALLS)[0]).toBe(17);
        },
        PLAY,
    );

    it(
        'has him call every five ticks while nobody strikes him, and never strike himself',
        async () => {
            whole();
            const from = scene.world.currentTick;
            const at = his()!.position.copy();
            await walker.step(26);
            const calls = since(from, CALLS);
            expect(calls.length).toBeGreaterThanOrEqual(5);
            expect(calls.slice(1).map((tick, n) => tick - calls[n])).toEqual(calls.slice(1).map(() => 5));
            expect(his()!.position.equals(at)).toBe(true);
            whole();
            await takeKey();
            expect(heard('You should deal with that ghost before trying to take the key again.')).toBe(true);
        },
        PLAY,
    );

    it(
        'lets him go when his player does, and calls him anew by the key',
        async () => {
            walker.me.teleport(walker.me.position.copy().move(2811, 4454));
            await walker.step(3);
            expect(his()).toBeUndefined();
            whole();
            await walker.go(2788, 4454, 0);
            await takeKey();
            expect(his()).toBeDefined();
            expect(await stage()).toBe(8);
        },
        PLAY,
    );

    it(
        'has him flee through the room when he is struck, and fall in the end',
        async () => {
            const from = scene.world.currentTick;
            let fled = 0;
            let faded = false;
            let chased = 0;
            let stepsBefore = 0;
            // Clicked in the very turn he fades: the client goes up to where he was, and what he is by then cannot be struck. No flight to judge
            let late = false;
            expectServerError(/Invalid npc 1541 option 2/);
            for (let turn = 0; turn < 1500 && his() && !isDying(his()!); turn++) {
                whole();
                const ghost = his()!;
                if (ghost.key !== DAYTH && !faded && !late) {
                    fled++;
                }
                const wasFaded = faded;
                faded = ghost.key !== DAYTH;
                const steps = ticksOf(journal, 'step').length;
                if (faded && wasFaded && !late) {
                    // Whoever struck him lets go in the turn after his change, and takes no step until they click again (t5945 to 5947); a
                    // cart that throws them off the rails is none
                    chased += Number(walker.me.interaction.active || steps !== stepsBefore);
                }
                stepsBefore = steps;
                let clicked = false;
                if (!faded && !walker.me.interaction.active) {
                    // Up to him first: from across the room he may be out of the picture
                    await walker.go(ghost.position.x, ghost.position.y, 4);
                    const seen = await walker.seen('Treus Dayth', 'npc', { option: 'Attack' });
                    if (seen) {
                        clicked = true;
                        await clickInView(player, time, seen.ref, 'Attack').catch(() => null);
                    }
                }
                // So that the fight shows more than one flight, and still ends
                if (fled < 3) {
                    setHitpoints(ghost, 100);
                }
                await walker.step();
                late = his()?.key !== DAYTH && (late || clicked);
            }
            expect(fled).toBeGreaterThanOrEqual(3);
            expect(chased).toBe(0);
            // Every call brings something, wherever the player stands: a silent one would leave ten ticks and more between two (1768, t5921 to 6005)
            const brought = since(from, CALLS);
            expect(brought.slice(1).filter((tick, n) => tick - brought[n] > 9)).toEqual([]);
            // Each flight from fading to coming back, by its way: 14 to 18 ticks recorded, 11 to 17 by the six places
            const [fades, comes] = [since(from, [Sound.fades]), since(from, [Sound.back])];
            const flights = fades.map(tick => comes.find(back => back > tick)! - tick);
            expect(flights.length).toBeGreaterThanOrEqual(3);
            expect(flights.filter(ticks => ticks < 11 || ticks > 18)).toEqual([]);
            // The blow, and a tick on his fall and the box together (t6008, 6009): he does not wait for it to be read
            await walker.outcome();
            const boxes = sent.strings.filter(({ text }) => text.includes('killing strike')).map(({ tick }) => tick);
            expect(boxes).toHaveLength(1);
            // He does not fade at the blow that kills him, a tick before the box
            expect(sent.sounds.filter(({ id, tick }) => id === Sound.fades && tick >= boxes[0] - 1)).toEqual([]);
            expect(sent.sounds.filter(({ id }) => id === Sound.falls).map(({ tick }) => tick)).toEqual(boxes);
            // As it was sent: a pickaxe on its way when he falls still lands, and shuts the box as any blow does (gone in its own tick at t6009)
            const inTheBox = sent.strings.filter(({ tick }) => tick === boxes[0]).map(({ text }) => text);
            expect(inTheBox.join(' ')).toContain('As you make the killing strike, the machinery within the room falls silent.');
            expect(await stage()).toBe(9);
            const silent = scene.world.currentTick;
            await walker.step(15);
            expect(since(silent, CALLS)).toEqual([]);
            expect(his()).toBeUndefined();
        },
        PLAY,
    );

    it(
        'leaves the key to whoever has beaten him, and the crystals to whoever has the key',
        async () => {
            whole();
            expect(await takeKey()).toEqual(["You take the key. It doesn't resist anymore."]);
            expect(walker.count('rs:crystal_mine_key')).toBe(1);
            await takeKey();
            expect(heard('You already have a key like that.')).toBe(true);

            await walker.go(2810, 4454, 2);
            await walker.use('Stairs', 'Walk-up', { near: { x: 2812, y: 4452 } });
            await walker.go(2692, 4438, 1);
            await walker.use('Stairs', 'Walk-down', { near: { x: 2692, y: 4436 } });
            expect([walker.at.x, walker.at.y]).toEqual([2758, 4454]);
            await walker.go(2773, 4451, 1);
            await walker.use('Large door', 'Open', { near: { x: 2773, y: 4450 } });
            expect(walker.at.y).toBeLessThan(4450);
            expect(await stage()).toBe(10);

            const strength = walker.me.skills.strength.exp;
            await walker.go(2786, 4428, 1);
            journal.splice(0);
            await walker.use('Crystal outcrop', 'Cut', { near: { x: 2787, y: 4428 } });
            const [cut] = ticksOf(journal, 'line', 'You cut a shard from the crystal.');
            expect(cut).toBeGreaterThan(0);
            expect(ticksOf(journal, 'sound', Sound.cut)).toEqual([cut]);
            expect(await stage()).toBe(11);
            expect(walker.me.skills.strength.exp - strength).toBe(22000);
            expect(await walker.screen()).toEqual(
                expect.arrayContaining(['You have completed the Haunted Mine Quest!', '2 Quest Points', '22,000 Strength XP']),
            );
            await walker.closeScreen();
            await walker.outcome();
            await walker.combine('rs:ball_of_wool', 'rs:salve_shard');
            expect(heard('You carefully string the shard of crystal.')).toBe(true);
            expect(walker.count('rs:salve_amulet')).toBe(1);
        },
        PLAY,
    );
});
