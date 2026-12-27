import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { OUTSIDE, TOMB, begins, isPlundering, putIn } from '@plugins/minigames/pyramid-plunder/game';
import { MUMMIES, SCARABS } from '@plugins/minigames/pyramid-plunder/guards';
import { CHAMBERS } from '@plugins/minigames/pyramid-plunder/rooms';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** Who guards Pyramid Plunder: the hand that comes out of the mummy's door, and a mummy and scarabs fought to their fall (OSRS 1857, t20805; 1843, t3005). */
describe("Pyramid Plunder's guards", () => {
    const PLAY = 900_000;
    const COMES_OFF = 0.5;
    const GOES_WRONG = 0.999;
    const THROWN = 846;

    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    /** Unset, chance has its way. */
    let luck: number | undefined;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const awake = (keys: string[]): Npc | undefined =>
        keys
            .flatMap(key => activeWorld.findNpcsByKey(key, self().instance.instanceId))
            .find(npc => npc.exists && areaContains(TOMB, npc.position));
    /** Fights it by hand until it is gone, never the worse for it. */
    const fights = async (npc: Npc, name: string): Promise<void> => {
        luck = undefined;
        // The walker would wait for somebody who is struck all the time to come to rest
        await walker.useNpc(name, 'Attack', { quiet: 0 });
        for (let tick = 0; tick < 200 && npc.exists; tick++) {
            await time.advance(1);
            self().skills.setLevel('hitpoints', 99);
        }
        await time.advance(4);
        expect(npc.exists).toBe(false);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2702, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 3288, y: 2801, level: 0 },
            skills: { thieving: 99, strength: 99, attack: 99, hitpoints: 99 },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        time = begun.time;
        walker = new Walker(scene, begun.player, time);
        journal = keepJournal(walker.me);
        const { next } = SeededRandomSource.prototype;
        jest.spyOn(SeededRandomSource.prototype, 'next').mockImplementation(function (this: SeededRandomSource) {
            const drawn = next.call(this);
            return luck ?? drawn;
        });
    }, 240_000);
    afterAll(async () => {
        jest.restoreAllMocks();
        await scene?.destroy();
    });

    it(
        'has a hand that comes out of the one door, five ticks after the search, and hurts five ticks later',
        async () => {
            luck = GOES_WRONG;
            let hands = 0;
            for (const [x, y, before] of [
                [3288, 2799, [3288, 2801]],
                [3293, 2794, [3295, 2794]],
                [3288, 2789, [3288, 2788]],
                [3283, 2794, [3282, 2794]],
            ] as [number, number, [number, number]][]) {
                await walker.go(...before);
                journal.splice(0);
                await walker.use('An anonymous looking door', 'Search', { near: { x, y }, quiet: 14 });
                const [begun] = ticksOf(journal, 'line', 'You use your thieving skills to search the stone panel.');
                const hand = ticksOf(journal, 'line', 'A mysterious bandaged hand punches you away from the door.  Ouch!');
                hands += hand.length;
                if (hand.length) {
                    expect(hand[0] - begun).toBe(5);
                    expect(ticksOf(journal, 'gesture', THROWN)).toEqual(hand);
                    expect(ticksOf(journal, 'hurt').map(tick => tick - begun)).toEqual([10]);
                } else {
                    expect(areaContains(TOMB, self().position)).toBe(true);
                    self().teleport(OUTSIDE.copy());
                    await time.advance(3);
                }
            }
            expect(hands).toBe(1);
        },
        PLAY,
    );

    it(
        'has a mummy in the eighth chamber that vanishes in a cloud of smoke when it falls',
        async () => {
            luck = COMES_OFF;
            begins(self());
            putIn(self(), CHAMBERS.length - 1);
            await time.advance(3);
            await walker.use('Speartrap', 'Pass', { quiet: 8 });
            await walker.use('Sarcophagus', 'Open', { quiet: 2 });
            await time.advance(12);
            const mummy = awake(MUMMIES);
            expect(mummy).toBeDefined();
            await fights(mummy!, 'Mummy');
            expect(ticksOf(journal, 'line', "The mummy you're fighting vanishes in a cloud of smoke.")).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'has scarabs that scuttle away',
        async () => {
            expect(isPlundering(self())).toBe(true);
            putIn(self(), 1);
            await time.advance(3);
            const [x, y] = CHAMBERS[1].chest;
            self().teleport(new Position(x + 1, y + 2, 0));
            await time.advance(3);
            luck = GOES_WRONG;
            await walker.use('Grand Gold Chest', 'Search', { quiet: 0 });
            for (let tick = 0; tick < 10 && !awake([SCARABS]); tick++) {
                await time.advance(1);
            }
            const swarm = awake([SCARABS]);
            expect(swarm).toBeDefined();
            await fights(swarm!, 'Scarab swarm');
            expect(ticksOf(journal, 'line', 'The scarabs scuttle away.')).toHaveLength(1);
        },
        PLAY,
    );
});
