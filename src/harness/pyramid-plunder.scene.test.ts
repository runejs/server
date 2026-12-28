import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { POISON_INTERVAL_TICKS, curePoison } from '@plugins/combat/core/poison';
import { LASTS_TICKS, OUTSIDE, TOMB, chamberIn, putIn } from '@plugins/minigames/pyramid-plunder/game';
import { MUMMIES, SCARABS } from '@plugins/minigames/pyramid-plunder/guards';
import { CHAMBERS } from '@plugins/minigames/pyramid-plunder/rooms';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/** Pyramid Plunder through the client, from Sophanem's gate on, every deed by the ticks of OSRS 1857, 552, 549 and 1843. */
describe('Pyramid Plunder', () => {
    const PLAY = 900_000;
    /** With this everything comes off at level 99, no sarcophagus of the first chambers has a mummy, and nobody finds the sceptre. */
    const COMES_OFF = 0.5;
    const GOES_WRONG = 0.999;
    /** The third of four, wherever one of four is drawn. */
    const TRUE_DOOR = 2;
    const VARPS = { urns: 820, rest: 821, room: 822 };
    const Seq = {
        AT_IT: 832,
        INTO_URN: 4340,
        BITTEN: 4341,
        LOOTED: 4342,
        PUSHES: 4344,
        LID: 4345,
        THROWN: 846,
        BEAT: 4337,
        SPINS: 1949,
        BITES: 1948,
        MUMMY_STRIKES: 1926,
    };
    const WINDOW = 428;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];
    /** Unset, chance has its way: a guard steps off the player's tile by it, and with one fixed draw always the same way, wall or none. */
    let luck: number | undefined = COMES_OFF;
    /** What the tomb's guards do, and the ticks of the sarcophagi's beat. */
    const moves: { tick: number; key: string; id: number }[] = [];
    const beats: number[] = [];
    /** The world's clock by the count the journal goes by, which is the player's own. */
    let ahead = 0;
    const now = (): number => activeWorld.currentTick + ahead;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const at = () => [walker.at.x, walker.at.y, walker.at.level];
    const bits = async (varp: number, from: number, count: number): Promise<number> =>
        ((await player.varp(varp)).value >>> from) & ((1 << count) - 1);
    /** Stands there among whoever strikes, and is none the worse for it. */
    const endures = async (ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks; tick++) {
            await time.advance(1);
            self().skills.setLevel('hitpoints', 99);
        }
    };
    /** Opens the chest a step or two away, and says it once the scarabs are there: the walker would wait for a player who is bitten every tick to come to rest. */
    const wakesScarabs = async (): Promise<void> => {
        self().skills.setLevel('hitpoints', 99);
        luck = GOES_WRONG;
        await walker.use('Grand Gold Chest', 'Search', { quiet: 0 });
        for (let tick = 0; tick < 10 && !guards().includes(SCARABS); tick++) {
            await time.advance(1);
        }
        luck = undefined;
    };
    const page = (): Entry[] => {
        journal.splice(0);
        return journal;
    };
    const first = (what: Entry['what'], detail?: number | string): number => ticksOf(journal, what, detail)[0];
    /** The ticks of these from the tick of a line on. */
    const from = (tick: number, what: Entry['what'], detail?: number | string): number[] =>
        ticksOf(journal, what, detail).map(each => each - tick);
    /** Whoever was woken in the tomb, by key: the same mummies walk another pyramid too. */
    const guards = (): string[] =>
        [SCARABS, ...MUMMIES]
            .flatMap(key => activeWorld.findNpcsByKey(key, self().instance.instanceId))
            .filter(npc => npc.exists && areaContains(TOMB, npc.position))
            .map(({ key }) => key);
    const plunder = (): number =>
        self().inventory.items.filter(item => item && ![gameId('rs:lockpick'), gameId('rs:shark')].includes(item.itemId)).length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2701, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 3284, y: 2813, level: 0 },
            skills: { thieving: 99, strength: 99, hitpoints: 99 },
            inventory: [gameId('rs:lockpick')],
            settings: { runEnabled: true, autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // Between two ticks the journal writes the player's own count of the coming one
        ahead = walker.me.tickQueue.currentTick + 1 - activeWorld.currentTick;
        const { playAnimation } = Npc.prototype;
        jest.spyOn(Npc.prototype, 'playAnimation').mockImplementation(function (this: Npc, animation) {
            if (areaContains(TOMB, this.position) && animation !== null) {
                moves.push({ tick: now(), key: this.key, id: typeof animation === 'object' ? animation.id : animation });
            }
            return playAnimation.call(this, animation);
        });
        const { instance } = walker.me;
        const { animateGameObject } = instance;
        instance.animateGameObject = (object, animation) => {
            if (animation === Seq.BEAT) {
                beats.push(now());
            }
            animateGameObject.call(instance, object, animation);
        };
        const { next } = SeededRandomSource.prototype;
        jest.spyOn(SeededRandomSource.prototype, 'next').mockImplementation(function (this: SeededRandomSource) {
            const drawn = next.call(this);
            return luck ?? drawn;
        });
    }, 240_000);
    beforeEach(() => {
        luck = COMES_OFF;
    });
    afterAll(async () => {
        jest.restoreAllMocks();
        await scene?.destroy();
    });

    it(
        'is in Sophanem, behind a gate, with Tarik before it',
        async () => {
            await walker.use('City gate', 'Open');
            expect(walker.at.y).toBeLessThan(2810);
            // He stands behind the pyramid
            await walker.go(3290, 2787, 1);
            const told = (await walker.useNpc('Tarik', 'Talk-to', { choices: ['How did you injure yourself?'], quiet: 6 })).join(' ');
            expect(told).toContain("I've been investigating that pyramid over there.");
            expect(told).toContain('Each subsequent room requires an extra 10 levels of thieving skill to enter.');
        },
        PLAY,
    );

    it(
        'has four doors, of which three lead into an empty tomb and one to the Guardian Mummy',
        async () => {
            const EMPTY = ['1968,4450,3', '1934,4450,2', '1968,4420,2'];
            const found: string[] = [];
            for (const [x, y, before] of [
                [3288, 2799, [3288, 2801]],
                [3293, 2794, [3295, 2794]],
                [3288, 2789, [3288, 2788]],
                [3283, 2794, [3282, 2794]],
            ] as [number, number, [number, number]][]) {
                await walker.go(...before);
                page();
                await walker.use('An anonymous looking door', 'Search', { near: { x, y }, quiet: 8 });
                const begun = first('line', 'You use your thieving skills to search the stone panel.');
                expect(from(begun, 'gesture', Seq.AT_IT)).toEqual([0, 1, 2]);
                expect(from(begun, 'line', 'You find a door! You open it')).toEqual([3]);
                found.push(at().join());
                const isMummys = at().join() === '1934,4420,3';
                expect(ticksOf(journal, 'line', 'successfully')).toHaveLength(isMummys ? 1 : 0);
                expect(ticksOf(journal, 'experience', 'thieving')).toHaveLength(isMummys ? 1 : 0);
                await walker.use('Tomb Door', 'Leave Tomb');
                expect(at()).toEqual([OUTSIDE.x, OUTSIDE.y, 0]);
            }
            expect(found.sort()).toEqual([...EMPTY, '1934,4420,3'].sort());
        },
        PLAY,
    );

    it(
        'is begun with the mummy, with a window that counts the ticks, everybody at once in the first chamber',
        async () => {
            self().teleport(new Position(1934, 4422, 3));
            await time.advance(3);
            const told = (
                await walker.useNpc('Guardian Mummy', 'Talk-to', {
                    choices: ['That sounds like fun, what do I do?', 'How do I leave the game?', "I'm ready to give it a go now."],
                    quiet: 6,
                })
            ).join(' ');
            expect(told).toContain("I'm not going to let you plunder my Master's tomb you know.");
            expect(told).toContain('just use a glowing door');
            expect(at()).toEqual([...CHAMBERS[0].arrive, 0]);
            expect((await player.look(0)).interfaces.walkable).toBe(WINDOW);
            const before = await bits(VARPS.rest, 22, 10);
            await time.advance(10);
            expect((await bits(VARPS.rest, 22, 10)) - before).toBe(10);
            expect([await bits(VARPS.room, 0, 9), await bits(VARPS.room, 9, 4), await bits(VARPS.rest, 8, 1)]).toEqual([21, 1, 1]);
        },
        PLAY,
    );

    it(
        'has spears one is thrown back by, and can put out of action',
        async () => {
            luck = GOES_WRONG;
            page();
            await walker.use('Speartrap', 'Pass', { quiet: 8 });
            const stood = first('line', 'You carefully try to temporarily deactivate the trap mechanism.');
            expect(from(stood, 'gesture', Seq.AT_IT)).toEqual([1, 3]);
            expect(from(stood, 'line', 'You fail to deactivate the trap.')).toEqual([5]);
            expect(from(stood, 'gesture', Seq.THROWN)).toEqual([5]);
            expect(from(stood, 'hurt')).toEqual([5]);
            expect(walker.at.y).toBeGreaterThan(4472);

            luck = COMES_OFF;
            page();
            await walker.use('Speartrap', 'Pass', { quiet: 8 });
            const tried = first('line', 'You carefully try');
            expect(from(tried, 'line', 'You deactivate the trap!')).toEqual([5]);
            expect(from(tried, 'experience', 'thieving')).toEqual([7]);
            expect(walker.at.y).toBeLessThan(4473);
            expect(await bits(VARPS.rest, 8, 1)).toBe(0);
        },
        PLAY,
    );

    it(
        'has urns that bite, and are looted all the same',
        async () => {
            luck = GOES_WRONG;
            page();
            await walker.use('Urn', 'Search', { quiet: 7 });
            const hand = first('gesture', Seq.INTO_URN);
            expect(from(hand, 'gesture', Seq.BITTEN)).toEqual([1]);
            expect(from(hand, 'line', "You've been bitten by something moving inside the urn.")).toEqual([3]);
            expect(from(hand, 'line', 'You have been poisoned!')).toEqual([3]);
            expect(from(hand, 'hurt')[0]).toBe(3);
            expect(await bits(VARPS.urns, 0, 30)).toBe(0);

            luck = COMES_OFF;
            page();
            await walker.use('Urn', 'Search', { quiet: 7 });
            const again = first('gesture', Seq.INTO_URN);
            expect(from(again, 'gesture', Seq.LOOTED)).toEqual([1]);
            expect(from(again, 'line', 'You successfully loot the urn!')).toEqual([1]);
            expect(from(again, 'experience', 'thieving')).toEqual([1]);
            expect(plunder()).toBe(1);
            // One urn's two bits, and nothing else
            expect([...Array(15).keys()].map(urn => 1 << (2 * urn))).toContain(await bits(VARPS.urns, 0, 30));
        },
        PLAY,
    );

    it(
        'has snakes to look for in them, which a snake charm quiets',
        async () => {
            page();
            await walker.use('Urn', 'Check for Snakes', { quiet: 6 });
            expect(ticksOf(journal, 'experience', 'thieving')).toHaveLength(1);
            await walker.use('Urn', 'Charm Snake', { quiet: 6 });
            expect(walker.chat).toContain('You need a snake charm to charm the snake.');
            self().giveItem('rs:snake_charm');
            await walker.use('Urn', 'Charm Snake', { quiet: 6 });
            const values = await Promise.all([...Array(15).keys()].map(urn => bits(VARPS.urns, 2 * urn, 2)));
            expect(values.filter(value => value === 3)).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'has a golden chest and a sarcophagus, whose lid one pushes until it gives',
        async () => {
            const had = plunder();
            page();
            await walker.use('Grand Gold Chest', 'Search', { quiet: 5 });
            const opened = first('gesture', Seq.AT_IT);
            expect(from(opened, 'experience', 'thieving')).toEqual([0]);
            expect(await bits(VARPS.rest, 2, 2)).toBe(1);
            expect(plunder()).toBe(had + 1);
            expect(guards()).toEqual([]);

            luck = GOES_WRONG;
            page();
            await walker.use('Sarcophagus', 'Open', { quiet: 2 });
            await time.advance(6);
            expect(ticksOf(journal, 'gesture', Seq.PUSHES).length).toBeGreaterThan(3);
            const pushes = ticksOf(journal, 'gesture', Seq.PUSHES);
            expect(pushes.at(-1)! - pushes[0]).toBe(pushes.length - 1);
            // On the beat, and only then
            luck = COMES_OFF;
            await time.advance(12);
            const gave = first('gesture', Seq.LID);
            expect(beats).toContain(gave);
            expect(new Set(beats.map(tick => tick % 5)).size).toBe(1);
            expect(from(gave, 'experience', 'strength')).toEqual([0]);
            expect([await bits(VARPS.rest, 0, 2), await bits(VARPS.urns, 30, 1)]).toEqual([1, 0]);
            expect(plunder()).toBe(had + 2);
        },
        PLAY,
    );

    it(
        "has four doors onward, and scarabs in the next chamber's chest",
        async () => {
            const dead = CHAMBERS[0].doors[0];
            page();
            await walker.use('Tomb Door', 'Pick-lock', { near: { x: dead[0], y: dead[1] }, quiet: 6 });
            const picked = first('line', 'You use your lockpick and attempt to open the door.');
            expect(from(picked, 'gesture', Seq.AT_IT)).toEqual([0]);
            expect(from(picked, 'experience', 'thieving')).toEqual([0]);
            expect(from(picked, 'line', 'This door leads to a dead end.')).toEqual([3]);
            const [x, y] = CHAMBERS[0].doors[TRUE_DOOR];
            await walker.use('Tomb Door', 'Pick-lock', { near: { x, y }, quiet: 6 });
            expect(at()).toEqual([...CHAMBERS[1].arrive, 0]);
            expect([await bits(VARPS.urns, 0, 30), await bits(VARPS.rest, 2, 2), await bits(VARPS.room, 0, 9)]).toEqual([0, 0, 31]);

            // The urn's snake has poisoned them, and what that takes comes in its own time: it is waited out
            curePoison(self());
            await time.advance(POISON_INTERVAL_TICKS + 2);
            self().teleport(new Position(CHAMBERS[1].chest[0] + 1, CHAMBERS[1].chest[1] + 2, 0));
            await time.advance(3);
            page();
            await wakesScarabs();
            const hand = first('gesture', Seq.AT_IT);
            expect(from(hand, 'hurt')[0]).toBe(0);
            expect(ticksOf(journal, 'hurt').length).toBeGreaterThan(0);
            expect(journal.find(({ what }) => what === 'hurt')!.detail).toBe(Math.floor(99 / 20));
            expect(ticksOf(journal, 'experience', 'thieving')).toEqual([]);
            expect(guards()).toEqual([SCARABS]);
            await endures(12);
            const bites = moves.filter(({ tick, id }) => id === Seq.BITES && tick > hand).map(({ tick }) => tick - hand);
            expect(moves.filter(({ id }) => id === Seq.SPINS).map(({ tick }) => tick - hand)).toContain(0);
            expect(bites[0]).toBeGreaterThanOrEqual(4);
            expect(bites[0]).toBeLessThanOrEqual(8);
            // Then one every tick
            expect(bites.slice(1, 4).map((tick, nth) => tick - bites[nth])).toEqual([1, 1, 1]);

            // They stay behind
            luck = COMES_OFF;
            const [onwardX, onwardY] = CHAMBERS[1].doors[TRUE_DOOR];
            await walker.use('Tomb Door', 'Pick-lock', { near: { x: onwardX, y: onwardY }, quiet: 6 });
            expect(at()).toEqual([...CHAMBERS[2].arrive, 0]);
            expect(guards()).toEqual([]);
        },
        PLAY,
    );

    it(
        'has a mummy in some of its sarcophagi, which strikes beside the scarabs and lets the player strike either',
        async () => {
            // The seventh chamber, where a player was struck by both at once a tile from lid and chest (1857, t21167): nothing stands between them there
            putIn(self(), 6);
            await time.advance(2);
            self().teleport(new Position(1949, 4430, 0));
            await time.advance(3);
            luck = 0;
            page();
            await walker.use('Sarcophagus', 'Open', { quiet: 2 });
            // The lid gives on the room's beat alone, and whether a mummy lies there is drawn once it is open
            for (let tick = 0; tick < 20 && !guards().length; tick++) {
                await endures(1);
            }
            luck = undefined;
            await endures(10);
            const mummy = guards();
            expect(mummy).toHaveLength(1);
            expect(MUMMIES).toContain(mummy[0]);
            const strikes = moves.filter(({ key, id }) => key === mummy[0] && id === Seq.MUMMY_STRIKES).map(({ tick }) => tick);
            // Three ticks after it stands there, or some more where it has to step aside first
            expect(strikes[0] - first('gesture', Seq.LID)).toBeGreaterThanOrEqual(8);

            await wakesScarabs();
            expect(guards()).toHaveLength(2);
            await endures(10);
            const since = now() - 1;
            await endures(8);
            for (const id of [Seq.MUMMY_STRIKES, Seq.BITES]) {
                expect(moves.filter(move => move.id === id && move.tick > since).length).toBeGreaterThan(0);
            }
            page();
            await walker.useNpc('Scarab swarm', 'Attack', { quiet: 0 });
            await endures(6);
            expect(ticksOf(journal, 'line', "I'm already under attack.")).toEqual([]);
            luck = COMES_OFF;
        },
        PLAY,
    );

    it(
        'asks whoever wants to leave whether they are sure',
        async () => {
            // A chamber of its own, without whoever was woken in the last
            putIn(self(), 2);
            await time.advance(3);
            await walker.use('Tomb Door', 'Leave Tomb', { choices: ["Ah, I think I'll stay a little longer."] });
            expect(at().slice(0, 2)).not.toEqual([OUTSIDE.x, OUTSIDE.y]);
            await walker.use('Tomb Door', 'Leave Tomb', { choices: ["Yes, I'm out of here."], quiet: 5 });
            expect(at()).toEqual([OUTSIDE.x, OUTSIDE.y, 0]);
            expect(chamberIn(self())).toBeUndefined();
            expect((await player.look(0)).interfaces.walkable).not.toBe(WINDOW);
            expect(await bits(VARPS.rest, 14, 8)).toBe(0);
        },
        PLAY,
    );

    it(
        'is over after five minutes, which the mummy tells whoever stands outside',
        async () => {
            self().teleport(new Position(1934, 4422, 3));
            await time.advance(3);
            page();
            await walker.useNpc('Guardian Mummy', 'Start-minigame');
            expect(at()).toEqual([...CHAMBERS[0].arrive, 0]);
            const begun = self().tickQueue.currentTick - (await bits(VARPS.rest, 22, 10));
            await time.advance(LASTS_TICKS + 3);
            const over = first('line', 'Your time is up...');
            expect(over - begun).toBeGreaterThanOrEqual(LASTS_TICKS - 1);
            expect(over - begun).toBeLessThanOrEqual(LASTS_TICKS + 1);
            expect(at()).toEqual([OUTSIDE.x, OUTSIDE.y, 0]);
            expect((await walker.outcome()).join(' ')).toContain("You've had your five minutes of plundering.");
        },
        PLAY,
    );

    it(
        'is over for whoever teleports out of it, and to be begun again by the sceptre',
        async () => {
            self().teleport(new Position(1934, 4422, 3));
            await time.advance(3);
            await walker.useNpc('Guardian Mummy', 'Start-minigame');
            expect(at()).toEqual([...CHAMBERS[0].arrive, 0]);
            self().giveItem('rs:pharoah_s_sceptre:9048');
            await walker.item('rs:pharoah_s_sceptre:9048', 'Teleport');
            await walker.outcome(['Jalsavrah.'], 6);
            expect(walker.at.level).toBe(3);
            expect(chamberIn(self())).toBeUndefined();
            expect((await player.look(0)).interfaces.walkable).not.toBe(WINDOW);
            expect(self().inventory.has('rs:pharoah_s_sceptre:9050')).toBe(true);
            await walker.useNpc('Guardian Mummy', 'Start-minigame');
            expect(at()).toEqual([...CHAMBERS[0].arrive, 0]);
            expect(await bits(VARPS.rest, 22, 10)).toBeLessThan(20);

            // As a spell does, far away
            self().teleport(new Position(3213, 3424, 0));
            await time.advance(3);
            expect((await player.look(0)).interfaces.walkable).not.toBe(WINDOW);
            expect(chamberIn(self())).toBeUndefined();
        },
        PLAY,
    );

    it(
        'lets out whoever stands in a chamber without a game',
        async () => {
            const [x, y] = CHAMBERS[0].arrive;
            self().teleport(new Position(x, y, 0));
            await time.advance(3);
            await walker.use('Tomb Door', 'Leave Tomb', { choices: ["Yes, I'm out of here."] });
            expect(at()).toEqual([OUTSIDE.x, OUTSIDE.y, 0]);
        },
        PLAY,
    );

    it(
        'has a sceptre that goes to three pyramids, out of the last of which one lets oneself',
        async () => {
            self().giveItem('rs:pharoah_s_sceptre');
            page();
            await walker.item('rs:pharoah_s_sceptre', 'Teleport');
            await walker.outcome(['Jaldraocht.'], 6);
            const went = first('gesture', 2881);
            expect(from(went, 'graphic', 715)).toEqual([0]);
            expect(Math.max(Math.abs(walker.at.x - 3232), Math.abs(walker.at.y - 2896))).toBeLessThanOrEqual(1);
            expect(self().inventory.has('rs:pharoah_s_sceptre:9046')).toBe(true);
            await walker.use('Pyramid entrance', 'Open', { quiet: 6 });
            expect(walker.at.y).toBe(2900);
        },
        PLAY,
    );

    it(
        'has nobody left in it who logs in again',
        async () => {
            self().teleport(new Position(1934, 4422, 3));
            await time.advance(3);
            await walker.useNpc('Guardian Mummy', 'Start-minigame');
            expect(at()).toEqual([...CHAMBERS[0].arrive, 0]);
            await scene.relog(time);
            await time.advance(3);
            const { x, y, level } = self().position;
            expect([x, y, level]).toEqual([OUTSIDE.x, OUTSIDE.y, 0]);
        },
        PLAY,
    );
});
