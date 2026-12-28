import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { Item, ORBS, Stage, hasBurntAll, notesOf, stageOf } from '@plugins/quests/underground-pass/stages';
import { WHISPERS } from '@plugins/quests/underground-pass/voices';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { SentToPlayer } from './util/sent';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Underground Pass from the King's word to the bottom of the first well, by clicks and on foot; from the castle to the cave the player is taken by
 * hand. Their Agility, Thieving and Ranged are far above anybody's, so that no throw of the dice has them slip: how one slips is in
 * underground-pass-cut-short. The page: plans/server/review/quest-underground-pass.md.
 */
describe('Underground Pass, the first cave', () => {
    const PLAY = 900_000;
    const BRIDGE_DOWN = 3240;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];
    let sent: SentToPlayer;

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        // Whatever Iban whispers meanwhile is by the dice
        return lines.slice(before).filter(line => !WHISPERS.includes(line));
    };
    const at = (x: number, y: number): { near: { x: number; y: number }; quiet: number } => ({
        near: { x, y },
        quiet: 6,
    });
    /** The ticks in which the bridge came down, and those in which it was heard to. */
    const bridgeFell = (): { seen: number[]; heard: number[] } => ({
        seen: sent.locs.filter(({ kind, id }) => kind === 'set' && id === BRIDGE_DOWN).map(({ tick }) => tick),
        heard: sent.sounds.filter(({ id }) => id === soundId('rs:sound/upass_bridgefall')).map(({ tick }) => tick),
    });
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    const nimble = (): void => {
        for (const skill of ['agility', 'thieving', 'ranged'] as const) {
            walker.me.skills.setLevel(skill, 500);
        }
        // Spikes, spears and the well's blast would kill whoever brings no food
        walker.me.skills.setLevel('hitpoints', 900);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 161, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2578, y: 3293, level: 1 },
            skills: { hitpoints: 99, defence: 99, ranged: 60, attack: 99, strength: 99 },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        questAt(walker.me, 'rs:plague_city', 'complete', { readScroll: true });
        questAt(walker.me, 'rs:biohazard', 'complete');
        lines = told(walker.me);
        sent = new SentToPlayer(walker.me, scene.world);
        nimble();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked by King Lathas, who will hear nothing of it from who shoots badly, and met by Koftik before the cave',
        async () => {
            await put(2434, 3315);
            expect(await since(() => walker.use(3213, 'Enter'))).toContain('You must talk to King Lathas before you can enter.');
            await put(2578, 3293, 1);
            const asked = heard(await walker.talk('King Lathas'));
            expect(asked).toContain('run by a madman named Iban.');
            expect(asked).toContain("Go prepared with food and armour or you won't last long.");
            expect([stage(), notesOf(walker.me).grid?.length]).toEqual([Stage.asked, 3]);
            expect(heard(await walker.talk('King Lathas'))).toContain('how are you managing down there?');

            await put(2434, 3315);
            // He speaks first to who would go in past him
            expect(heard(await walker.use(3213, 'Enter', { choices: ['Tell me more...'] }))).toContain('No one knows...');
            expect(stage()).toBe(Stage.metKoftik);
            expect(heard(await walker.talk('Koftik'))).toContain("but you'll have to go in alone.");
            expect(await since(() => walker.use(3213, 'Enter'))).toContain('You cautiously enter the cave...');
            expect(stands()).toEqual([2494, 9716, 0]);
            // Out by the mouth, and in again
            expect(await since(() => walker.use(3214, 'Leave', at(2496, 9713)))).toEqual(['You leave the underground pass.']);
            expect(stands()).toEqual([2436, 3315, 0]);
            await walker.use(3213, 'Enter');
            expect(stands()).toEqual([2494, 9716, 0]);
        },
        PLAY,
    );

    it(
        'climbs over three slides to the ledge, burns the rope that holds the bridge up, and runs across',
        async () => {
            await walker.go(2479, 9721);
            expect(await since(() => walker.use(3309, 'Climb-over', at(2478, 9721)))).toEqual([
                'You climb onto the rock...',
                '...and step down the other side.',
            ]);
            expect(stands()).toEqual([2477, 9721, 0]);
            await walker.go(2468, 9723);
            await walker.use(3309, 'Climb-over', at(2467, 9723));
            await walker.go(2460, 9721);
            await walker.use(3309, 'Climb-over', at(2460, 9720));
            expect(stands()).toEqual([2460, 9719, 0]);

            const met = heard(await walker.talk('Koftik', ['What does it say?']));
            expect(met).toContain('Charred arrows?');
            expect((await walker.screen()).join(' ')).toContain('only Zamorak can unlock');
            await walker.closeScreen();
            expect(walker.count(Item.cloth)).toBe(1);

            give('rs:shortbow', 'rs:bronze_arrow', 'rs:bronze_arrow');
            await walker.combine(Item.cloth, 'rs:bronze_arrow');
            expect([walker.count(Item.cloth), walker.count('rs:bronze_fire_arrows')]).toEqual([0, 1]);
            await walker.go(2461, 9716, 2);
            expect(await since(() => walker.use(3340, 'Fire-at', { quiet: 4 }))).toContain("You can't get a clear shot from here.");
            await walker.useOn('rs:bronze_fire_arrows', 'Fire', 'object');
            expect(walker.count('rs:bronze_fire_arrows_lit')).toBe(1);

            await walker.go(2454, 9723, 1);
            expect(await since(() => walker.use(3340, 'Fire-at', { quiet: 4 }))).toContain(
                "You'll need to equip a bow before you can fire arrows at the rope.",
            );
            await walker.item('rs:shortbow', 'Wield');
            await walker.step(2);
            expect(await since(() => walker.use(3340, 'Fire-at', { quiet: 4 }))).toContain(
                'You need something to fire that will make the bridge drop.',
            );
            await walker.item('rs:bronze_fire_arrows_lit', 'Wield');
            await walker.step(2);
            expect(await since(() => walker.use(3340, 'Fire-at', { quiet: 10 }))).toEqual([
                'You fire your arrow at the rope supporting the bridge...',
                'The arrow impales the rope support.',
                'The bridge falls.',
                'You rush across the bridge.',
            ]);
            expect([...stands(), stage()]).toEqual([2442, 9716, 0, Stage.overBridge]);
            expect(walker.me.equipment.has('rs:bronze_fire_arrows_lit')).toBe(false);
            expect(bridgeFell().seen).toHaveLength(1);
            expect(bridgeFell().heard).toEqual(bridgeFell().seen);
        },
        PLAY,
    );

    it(
        'goes back over the bridge by the lever, and is let over it again by another arrow',
        async () => {
            expect(await since(() => walker.use(3241, 'Pull', { quiet: 8 }))).toEqual([
                'You pull the old lever...',
                'You cross the lowered bridge.',
            ]);
            expect(stands()).toEqual([2447, 9716, 0]);
            expect(bridgeFell().seen).toHaveLength(2);
            expect(bridgeFell().heard).toEqual(bridgeFell().seen);
            expect(heard(await walker.talk('Koftik'))).toContain('perhaps you need it?');
            expect(walker.count(Item.cloth)).toBe(1);
            give('rs:bronze_fire_arrows_lit');
            await walker.item('rs:bronze_fire_arrows_lit', 'Wield');
            await walker.go(2454, 9723, 1);
            await walker.use(3340, 'Fire-at', { quiet: 10 });
            expect([...stands(), stage()]).toEqual([2442, 9716, 0, Stage.overBridge]);
            await walker.go(2436, 9725, 1);
            await walker.take(Item.plank);
        },
        PLAY,
    );

    it(
        'swings over the pit by a rope that is lost, and finds the way over the grid that is theirs alone',
        async () => {
            give(Item.rope);
            await walker.go(2461, 9698, 1);
            expect(await since(() => walker.useOn(Item.rope, 'Rock', 'object', { near: { x: 2460, y: 9699 }, quiet: 8 }))).toEqual([
                'You tie the rope to the rock...',
                'You skillfully swing across.',
                'The rope gets tangled in some stalagmites.',
                "You've lost your rope.",
            ]);
            expect([...stands(), walker.count(Item.rope)]).toEqual([2466, 9699, 0, 0]);
            await walker.go(2491, 9692);
            await walker.use(3309, 'Climb-over', at(2491, 9691));
            await walker.go(2483, 9679);
            await walker.use(3309, 'Climb-over', at(2482, 9679));
            expect(heard(await walker.talk('Koftik'))).toContain('Here we must all take our own path.');

            // A wrong tile first: the pair of rows farthest from the right one
            const [first, second, third] = notesOf(walker.me).grid!;
            const rowOf = (pair: number): number => 9673 + 2 * (pair - 1);
            await walker.go(2478, rowOf(first === 1 ? 5 : 1));
            const fell = await since(async () => {
                await walker.go(2475, rowOf(first === 1 ? 5 : 1)).catch(() => undefined);
                await time.advance(6);
            });
            expect(fell.slice(0, 2)).toEqual(["It's a trap!", 'You fall onto the spikes.']);
            expect(walker.at.y).toBeLessThan(9570);
            expect(await since(() => walker.use(3365, 'Climb'))).toContain('You crawl out of the pit.');
            expect(stands()).toEqual([2477, 9677, 0]);

            await walker.go(2477, rowOf(first));
            await walker.go(2473, rowOf(first));
            await walker.go(2473, rowOf(second));
            await walker.go(2469, rowOf(second));
            await walker.go(2469, rowOf(third));
            await walker.go(2466, rowOf(third));
            await walker.go(2466, 9673);
            expect(await since(() => walker.use(3337, 'Pull', { quiet: 6 }))).toEqual([
                'You pull the lever...',
                'The portcullis opens.',
                'The portcullis closes.',
            ]);
            expect(stands()).toEqual([2464, 9677, 0]);
        },
        PLAY,
    );

    it(
        'comes past the holes in the wall, and has the four orbs, one of them from under a log',
        async () => {
            for (const [holeX, holeY, from, row] of [
                [2443, 9677, 2444, 9677],
                [2440, 9677, 2441, 9677],
                [2435, 9675, 2436, 9676],
                [2432, 9675, 2433, 9676],
                [2430, 9675, 2431, 9676],
            ]) {
                await walker.go(from, row);
                const past = await since(() =>
                    walker.use(3234, 'Search', { near: { x: holeX, y: holeY }, choices: ["Yes, I'll give it a go."], quiet: 5 }),
                );
                expect(past).toEqual(['You try to disarm the trap...', '...and succeed, you quickly walk past.']);
            }
            // Behind three flat rocks, each with a plank over it
            for (const [x, y] of [
                [2418, 9681],
                [2418, 9685],
                [2416, 9689],
            ]) {
                await walker.go(x, y - 1);
                expect(await since(() => walker.useOn(Item.plank, 'Flat rock', 'object', { near: { x, y }, quiet: 5 }))).toEqual([
                    'You place the plank across the flat rock...',
                    '...and quickly walk over.',
                ]);
                expect(walker.at.y).toBe(y + 1);
            }
            await walker.take(ORBS[3]);
            for (const [x, y] of [
                [2416, 9689],
                [2418, 9685],
                [2418, 9681],
            ]) {
                await walker.go(x, y + 1);
                await walker.useOn(Item.plank, 'Flat rock', 'object', { near: { x, y }, quiet: 5 });
            }
            expect(walker.count(Item.plank)).toBe(1);
            await walker.go(2387, 9685, 1);
            await walker.take(ORBS[2]);
        },
        PLAY,
    );

    it(
        'takes the last two, burns all four, and is dragged down the well that threw them out before',
        async () => {
            for (const [x, y] of [
                [2408, 9674],
                [2404, 9675],
                [2401, 9675],
                [2396, 9677],
                [2393, 9676],
            ]) {
                await walker.go(x + 1, y);
                await walker.useOn(Item.plank, 'Flat rock', 'object', { near: { x, y }, quiet: 5 });
                expect(walker.at.x).toBe(x - 1);
            }
            await walker.take(ORBS[1]);
            await walker.go(2384, 9668, 1);
            const orb = await since(() => walker.use(3339, 'Search', { choices: ["Yes, I'll give it a go."], quiet: 5 }));
            expect(orb).toContain('...and succeed long enough to take the Orb.');
            expect(ORBS.map(key => walker.count(key))).toEqual([1, 1, 1, 1]);

            await put(2418, 9673);
            await walker.take(Item.journal);
            await walker.item(Item.journal, 'Read');
            await time.advance(8);
            expect((await walker.screen()).join(' ')).toContain('treacherous');
            await walker.closeScreen();
            const thrown = await since(() => walker.use(3264, 'Climb-down', { quiet: 8 }));
            expect(thrown).toContain('... A mystical force seems to blast you out of the well!');
            expect(await since(() => walker.useOn(ORBS[1], 'Well', 'object', { quiet: 5 }))).toContain(
                'A mystical force blasts the orb back out.',
            );

            await put(2453, 9680);
            for (const orb of ORBS) {
                await walker.useOn(orb, 'Furnace', 'object', { quiet: 7 });
                expect(walker.count(orb)).toBe(0);
            }
            expect(hasBurntAll(walker.me)).toBe(true);
            await put(2418, 9673);
            expect(await since(() => walker.use(3264, 'Climb-down', { quiet: 6 }))).toEqual([
                'You climb into the well...',
                'You feel the grip of icy hands all around you...',
                '... slowly dragging you further down into the caverns.',
            ]);
            expect([...stands(), stage()]).toEqual([2423, 9660, 0, Stage.downWell]);
            expect(await since(() => walker.use(3360, 'Search', { quiet: 5 }))).toContain('...inside you find some food.');
            expect(walker.count('rs:salmon')).toBe(2);
        },
        PLAY,
    );
});
