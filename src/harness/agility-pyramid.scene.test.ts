import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';

const id = (key: string) => findItem(key)!.gameId;

type Lap =
    | {
          click: number;
          at: [number, number, number];
          option: string;
          from: [number, number, number];
          to: [number, number, number];
          xp: number;
      }
    | { stone: [number, number, number]; behind: [number, number]; to: [number, number]; xp: number };

/** One lap as OSRS recorded it (rune-js-research, research/MOVEMENT.md), in order. */
const LAP: Lap[] = [
    { click: 10857, at: [3354, 2831, 0], option: 'Climb-up', from: [3355, 2830, 0], to: [3355, 2833, 1], xp: 0 },
    { stone: [3355, 2841, 1], behind: [3355, 2840], to: [3355, 2843], xp: 12 },
    { click: 10865, at: [3354, 2849, 1], option: 'Climb-over', from: [3355, 2848, 1], to: [3355, 2850, 1], xp: 8 },
    { click: 10860, at: [3364, 2851, 1], option: 'Cross', from: [3363, 2851, 1], to: [3368, 2851, 1], xp: 52 },
    { click: 10868, at: [3375, 2845, 1], option: 'Cross', from: [3375, 2845, 1], to: [3375, 2840, 1], xp: 56.4 },
    { stone: [3375, 2836, 1], behind: [3375, 2837], to: [3375, 2834], xp: 12 },
    { click: 10882, at: [3370, 2831, 1], option: 'Cross', from: [3372, 2832, 1], to: [3367, 2832, 1], xp: 56.4 },
    { click: 10886, at: [3362, 2831, 1], option: 'Cross', from: [3363, 2832, 1], to: [3359, 2832, 1], xp: 52 },
    { click: 10857, at: [3356, 2833, 1], option: 'Climb-up', from: [3357, 2832, 1], to: [3356, 2835, 2], xp: 0 },
    { click: 10884, at: [3356, 2837, 2], option: 'Cross', from: [3357, 2836, 2], to: [3357, 2841, 2], xp: 56.4 },
    { click: 10859, at: [3356, 2847, 2], option: 'Jump', from: [3357, 2846, 2], to: [3357, 2849, 2], xp: 22 },
    { click: 10861, at: [3360, 2849, 2], option: 'Cross', from: [3359, 2849, 2], to: [3364, 2849, 2], xp: 56.4 },
    { stone: [3368, 2849, 2], behind: [3367, 2849], to: [3370, 2849], xp: 12 },
    { click: 10860, at: [3372, 2839, 2], option: 'Cross', from: [3372, 2840, 2], to: [3372, 2836, 2], xp: 52 },
    { click: 10865, at: [3370, 2833, 2], option: 'Climb-over', from: [3371, 2834, 2], to: [3369, 2834, 2], xp: 8 },
    { click: 10859, at: [3364, 2833, 2], option: 'Jump', from: [3366, 2834, 2], to: [3363, 2834, 2], xp: 22 },
    { click: 10857, at: [3358, 2835, 2], option: 'Climb-up', from: [3359, 2834, 2], to: [3358, 2837, 3], xp: 0 },
    { click: 10865, at: [3358, 2839, 3], option: 'Climb-over', from: [3358, 2838, 3], to: [3358, 2840, 3], xp: 8 },
    { click: 10888, at: [3358, 2843, 3], option: 'Cross', from: [3359, 2843, 3], to: [3359, 2847, 3], xp: 52 },
    { click: 10859, at: [3370, 2841, 3], option: 'Jump', from: [3370, 2843, 3], to: [3370, 2840, 3], xp: 22 },
    { click: 10868, at: [3370, 2835, 3], option: 'Cross', from: [3370, 2835, 3], to: [3365, 2835, 3], xp: 56.4 },
    { click: 10857, at: [3360, 2837, 3], option: 'Climb-up', from: [3361, 2836, 3], to: [3041, 4695, 2], xp: 0 },
    { click: 10859, at: [3040, 4697, 2], option: 'Jump', from: [3041, 4696, 2], to: [3041, 4699, 2], xp: 22 },
    { click: 10865, at: [3042, 4701, 2], option: 'Climb-over', from: [3041, 4701, 2], to: [3043, 4701, 2], xp: 8 },
    { stone: [3048, 4700, 2], behind: [3048, 4701], to: [3048, 4698], xp: 12 },
    { click: 10859, at: [3048, 4695, 2], option: 'Jump', from: [3048, 4697, 2], to: [3048, 4694, 2], xp: 22 },
    { click: 10865, at: [3047, 4693, 2], option: 'Climb-over', from: [3048, 4694, 2], to: [3046, 4694, 2], xp: 8 },
    { click: 10857, at: [3042, 4695, 2], option: 'Climb-up', from: [3043, 4694, 2], to: [3043, 4697, 3], xp: 0 },
];

/** The sounds each obstacle plays in the recorded lap (cap1757), by what is clicked; the steps play none. */
const SOUNDS: Record<string, number[]> = {
    stone: [1396, 2455],
    10865: [2453],
    10860: [2451],
    10886: [2451],
    10888: [2451],
    10868: [2470],
    10882: [2450, 2455],
    10884: [2450, 2455],
    10861: [2450, 2455],
    10859: [2465],
    10857: [],
};

/**
 * The Agility Pyramid: a lap as OSRS recorded it, each obstacle's landing, XP and sounds, the pyramid top at the summit
 * with its jingle, the passage down with the lap's 300 and its message box, the moving block's grinding, and Simon
 * Templeton's 1,000 coins for the top.
 */
describe('the Agility Pyramid', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const waitAt = async (to: string, ticks = 25) => {
        for (let tick = 0; tick < ticks && where() !== to; tick++) {
            await time.advance(1);
        }
    };
    const put = async (x: number, y: number, level: number) => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    /** Every sound the client is sent and every animation of the player's own, from the moment it is cleared: kept by wrapping the clock's advance. */
    let heard: Array<{ type: string; soundId?: number; id?: number }> = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 89 });
        scene.placePlayer({ at: { x: 3355, y: 2829 }, skills: { agility: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            heard.push(
                ...(result.observations as typeof heard).filter(o => o.type.startsWith('message.PlaySound') || o.type === 'self.animation'),
            );
            return result;
        };
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('runs a lap from the ground to the summit, each obstacle landing where OSRS does', async () => {
        for (const step of LAP) {
            const before = xp();
            heard = [];
            if ('stone' in step) {
                const [x, y, level] = step.stone;
                await put(step.behind[0], step.behind[1], level);
                await player.walkTo(x, y);
                await waitAt(`${step.to[0]},${step.to[1]},${level}`);
                expect([where(), JSON.stringify(step)]).toEqual([`${step.to[0]},${step.to[1]},${level}`, JSON.stringify(step)]);
            } else {
                await put(...step.from);
                const object = (await player.look(15)).entities.find(
                    entity =>
                        entity.type === 'object' && entity.id === step.click && entity.at.x === step.at[0] && entity.at.y === step.at[1],
                );
                if (!object) {
                    throw new Error(`no object ${step.click} at ${step.at.join(',')} in view from ${where()}`);
                }
                await clickInView(player, time, object.ref, step.option);
                await waitAt(step.to.join(','));
                expect([where(), step.click, step.at.join(',')]).toEqual([step.to.join(','), step.click, step.at.join(',')]);
            }
            // Each obstacle pays as it finishes, a few ticks after the landing
            await time.advance(6);
            expect([xp() - before, JSON.stringify(step)]).toEqual([expect.closeTo(step.xp, 1), JSON.stringify(step)]);
            const expected = SOUNDS['stone' in step ? 'stone' : step.click];
            const played = heard.filter(o => o.type === 'message.PlaySound').map(o => o.soundId);
            expect([played, JSON.stringify(step)]).toEqual([expect.arrayContaining(expected), JSON.stringify(step)]);
        }
    });

    it('is crossed back from the other end of each, by the object there, and never walked through first', async () => {
        for (const { click, at, stand, to, animations } of [
            // The three that did not answer: the end of a ledge, the end of a plank, and the start of a gap
            { click: 10887, at: [3360, 2831], stand: [3359, 2832, 1], to: '3363,2832,1', animations: [752, 758] },
            { click: 10867, at: [3365, 2835], stand: [3365, 2835, 3], to: '3370,2835,3', animations: [] },
            { click: 10863, at: [3357, 2836], stand: [3357, 2836, 2], to: '3357,2841,2', animations: [3057, 3058] },
            // A low wall from its far side, which took the player back through it and over again
            { click: 10865, at: [3354, 2849], stand: [3355, 2850, 1], to: '3355,2848,1', animations: [840] },
        ] as { click: number; at: number[]; stand: [number, number, number]; to: string; animations: number[] }[]) {
            await put(...stand);
            heard = [];
            const object = (await player.look(8)).entities.find(
                entity => entity.type === 'object' && entity.id === click && entity.at.x === at[0] && entity.at.y === at[1],
            )!;
            await clickInView(player, time, object.ref, 'Cross').catch(() => clickInView(player, time, object.ref, 'Climb-over'));
            await waitAt(to);
            await time.advance(4);
            expect([click, where()]).toEqual([click, to]);
            const seen = heard.filter(o => o.type === 'self.animation').map(o => o.id);
            expect([click, seen.filter(id => animations.includes(id as number))]).toEqual([click, animations]);
        }
    });

    it('drops the pyramid top at the feet of a player with a full pack', async () => {
        fillPack(self());
        const rocks = (await player.look(5)).entities.find(entity => entity.type === 'object' && entity.id === 10851)!;
        await clickInView(player, time, rocks.ref, 'Climb');
        for (let tick = 0; tick < 8 && atFeet(self(), 'rs:pyramid_top') === 0; tick++) {
            await time.advance(1);
        }
        expect(atFeet(self(), 'rs:pyramid_top')).toBe(1);
        expect(self().inventory.has(id('rs:pyramid_top'))).toBe(false);
        // As before the climb, for the next
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        delete self().savedMetadata['agility:pyramid_top_taken'];
        heard = [];
        await time.advance(2);
    });

    it('finds a pyramid top at the summit, and passes down to the base for the lap bonus', async () => {
        // The jingles the server plays to the player (a headless client plays music only when recording it)
        const jingles: unknown[] = [];
        const music = self().music;
        const jingle = music.jingle.bind(music);
        music.jingle = ((key: Parameters<typeof music.jingle>[0], ...rest: unknown[]) => {
            jingles.push(key);
            return (jingle as (...args: unknown[]) => unknown)(key, ...rest);
        }) as typeof music.jingle;
        const rocks = (await player.look(5)).entities.find(entity => entity.type === 'object' && entity.id === 10851)!;
        await clickInView(player, time, rocks.ref, 'Climb');
        for (let tick = 0; tick < 6 && !self().inventory.has(id('rs:pyramid_top')); tick++) {
            await time.advance(1);
        }
        expect(self().inventory.has(id('rs:pyramid_top'))).toBe(true);
        // The climb's climbing_loop, and pyramid_top's jingle a tick after it (as recorded)
        expect(heard.map(o => o.soundId)).toContain(2454);
        expect(jingles).toEqual(['rs:jingle_151']);
        music.jingle = jingle;
        self().interfaceState.closeAllSlots();
        await put(3045, 4696, 3);
        const before = xp();
        const door = (await player.look(5)).entities.find(entity => entity.type === 'object' && entity.id === 10855)!;
        await clickInView(player, time, door.ref, 'Enter');
        await waitAt('3364,2830,0', 10);
        expect(where()).toBe('3364,2830,0');
        expect(xp() - before).toBeCloseTo(300);
        // The passage told in a message box, as recorded, not in the chat
        await time.advance(1);
        const shown = Object.values((await player.interfaces()).widgets)
            .flat()
            .map(widget => (widget as { text?: string }).text ?? '')
            .join(' ');
        expect(shown).toContain('You climb down the steep passage. It leads to the base of the pyramid.');
        self().interfaceState.closeAllSlots();
    });

    it('slides the moving block on the first level out two tiles and back, every 15 ticks', async () => {
        const { activeWorld } = await import('@engine/world');
        const block = activeWorld.npcList.find(npc => npc?.key === 'rs:pyramid_block')!;
        expect(block).toBeDefined();
        // Beside its home, where its grinding is heard (radius 5, as recorded)
        await put(3371, 2845, 1);
        heard = [];
        const seen = new Set<number>();
        for (let tick = 0; tick < 16; tick++) {
            await time.advance(1);
            seen.add(block.position.x);
        }
        expect([...seen].sort()).toEqual([3372, 3373, 3374]);
        expect(heard.filter(o => o.type === 'message.PlaySoundAtPosition').map(o => o.soundId)).toContain(1395);
    });

    it('buys the pyramid top as Simon Templeton does: once he has had his say, 1,000 coins for it', async () => {
        await put(3346, 2827, 0);
        const chat = new Conversation(player, time);
        const simon = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.name === 'Simon Templeton');
        expect(simon).toBeDefined();
        const useTopOnSimon = async () => {
            const slot = self().inventory.findIndex(id('rs:pyramid_top'));
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${slot}`, 'Use');
            await time.advance(1);
            const row = (await player.menuFor(simon!.ref)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(simon!.ref, row.option);
        };
        // Before he has explained himself, he will not take it (as recorded)
        await useTopOnSimon();
        await chat.until('Gimme a chat and lemme explain what these are all about first!');
        expect(self().inventory.has(id('rs:pyramid_top'))).toBe(true);
        await time.advance(1);
        await chat.click('Click here to continue');
        // His talk, as recorded, through to the end
        await clickInView(player, time, simon!.ref, 'Talk-to');
        const said = await chat.through([]);
        expect(said.join(' ')).toContain("I'll give you 1000 coins for every artefact you get for me.");
        expect(said.join(' ')).toContain('Good on ya, mate!');
        // Talked to again with the top held (the transcript's second stage): sold for 1,000
        await clickInView(player, time, simon!.ref, 'Talk-to');
        const sold = await chat.through(['Sell it.']);
        expect(sold.join(' ')).toContain('Hello, Simon.');
        expect(sold.join(' ')).toContain('You hand over the artefact(s) and Simon hands you 1000 coins.');
        expect(sold.join(' ')).toContain('Mind your own bizzo, mate.');
        expect(self().inventory.has(id('rs:pyramid_top'))).toBe(false);
        expect(self().inventory.amount(id('rs:coins'))).toBe(1000);
        // A top used on him once he has explained himself: bought at once
        self().giveItem(id('rs:pyramid_top'));
        await useTopOnSimon();
        await chat.until('You hand over the artefact(s) and Simon hands you 1000 coins.');
        await chat.through([]);
        expect(self().inventory.amount(id('rs:coins'))).toBe(2000);
        // After a sale, with nothing to sell (the third stage)
        await clickInView(player, time, simon!.ref, 'Talk-to');
        const after = await chat.through([]);
        expect(after.join(' ')).toContain('Got any new pyramid artefacts for me?');
        expect(after.join(' ')).toContain('Well, keep my offer in mind if you do find one.');
    });
});
