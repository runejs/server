import { Position } from '@engine/world/position';
import { AXE_OVERLAY } from '@plugins/minigames/duel-arena/screens';
import { BONES } from '@plugins/minigames/mage-training-arena/graveyard';
import { earn, pointsOf } from '@plugins/minigames/mage-training-arena/points';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/** The Mage Training Arena's Creature Graveyard: Jagex's manual, article 2334 (9 December 2006), and an OSRS recording (1757). */
describe('the Creature Graveyard', () => {
    const BANANA = 'rs:banana';
    const MAGIC_TAB = 6;
    const BONES_TO_BANANAS = (192 << 16) | 7;
    const PANEL = 196;
    const PORTAL = { x: 3366, y: 3318 };
    /** A pile that is of the first kind on the map, and where one stands at it. */
    const PILE = { x: 3353, y: 9646 };
    const AT_PILE = { x: 3354, y: 9646, level: 1 };
    const CHUTE = { x: 3354, y: 9642 };
    const RUNES = ['rs:water_rune', 'rs:nature_rune', 'rs:death_rune', 'rs:blood_rune'];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): [number, number, number] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const exp = (): number => q.me().skills.get('magic').exp;
    const hitpoints = (): number => q.me().skills.get('hitpoints').level;
    const overlay = async (): Promise<number> => (await player.interfaces()).interfaces.walkable ?? -1;
    const kindOfPile = async (): Promise<number> => {
        const { entities } = await player.look(4);
        const pile = entities.find(({ type, at: there }) => type === 'object' && there.x === PILE.x && there.y === PILE.y);
        return BONES.findIndex(({ pile: id }) => id === pile?.id);
    };
    const enters = async (): Promise<string[]> => {
        await q.goTo({ x: 3364, y: 3318 });
        await q.clicks(10781, PORTAL, 'Enter');
        return q.told(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1507, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3364, y: 3318 }, skills: { magic: 15, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        q.give({ 'rs:progress_hat': 1, 'rs:nature_rune': 100, 'rs:water_rune': 100, 'rs:earth_rune': 100 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets nobody in with bones or with fruit', async () => {
        for (const key of [BANANA, 'rs:bones', 'rs:bones_big', 'rs:bananas_5']) {
            q.give({ [key]: 1 });
            expect(await enters()).toEqual(["You can't take any bones, bananas or peaches into the Creature Graveyard."]);
            q.me().removeFirstItem(key);
        }
        expect(await enters()).toContain("You've entered the Creature Graveyard.");
        expect(at()).toEqual([3363, 9639, 1]);
        expect(await overlay()).toBe(PANEL);
    }, 240_000);

    it('has a pile become the next kind of bones with every fourth, and round again', async () => {
        for (const [kind, { item, pile }] of BONES.entries()) {
            await q.goTo(AT_PILE);
            expect(await kindOfPile()).toBe(kind);
            for (let bone = 1; bone <= 4; bone++) {
                await q.clicks(pile, PILE, 'Grab');
                await q.until(() => q.held(item) === bone, 6);
                expect(q.held(item)).toBe(bone);
                await q.me().interfaceState.closeAllSlots();
            }
            await time.advance(1);
        }
        expect(await kindOfPile()).toBe(0);
    }, 600_000);

    it('has the spell make fruit of all bones at once, one to four by their kind', async () => {
        q.me().inventory.clear();
        q.give({ 'rs:progress_hat': 1, 'rs:nature_rune': 100, 'rs:water_rune': 100, 'rs:earth_rune': 100 });
        BONES.forEach(({ item }) => q.give({ [item]: 1 }));
        const before = exp();
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${BONES_TO_BANANAS}`);
        await time.advance(4);
        expect(q.held(BANANA)).toBe(10);
        expect(BONES.map(({ item }) => q.held(item))).toEqual([0, 0, 0, 0]);
        expect(q.held('rs:nature_rune')).toBe(99);
        expect(exp() - before).toBe(25);
    }, 60_000);

    it('pays a point, a rune and 25 experience for every sixteen, what is left over counted with the next', async () => {
        const runes = (): number => RUNES.reduce((sum, key) => sum + q.held(key), 0);
        const deposits = async (): Promise<string> => {
            await q.goTo({ x: 3355, y: 9642, level: 1 });
            await q.clicks(10735, CHUTE, 'Deposit');
            await time.advance(3);
            return q.me().interfaceState.widgetOpen('chatbox') ? talkThrough(player, time) : '';
        };
        const before = { points: pointsOf(q.me()).graveyard, runes: runes(), exp: exp() };
        // Ten of them, for which there is nothing yet
        expect(await deposits()).toBe('');
        expect([q.held(BANANA), pointsOf(q.me()).graveyard - before.points]).toEqual([0, 0]);
        q.give({ [BANANA]: 6 });
        expect(await deposits()).toContain("Congratulations - you've been awarded a rune and extra magic XP.");
        expect([pointsOf(q.me()).graveyard - before.points, runes() - before.runes, exp() - before.exp]).toEqual([1, 1, 25]);
        expect(await deposits()).toContain("You don't have any bananas or peaches to deposit.");
    }, 240_000);

    it('has bones fall every ten ticks, and hurt who stays where one fell by two', async () => {
        await q.goTo(AT_PILE);
        q.me().interfaceState.closeAllSlots();
        const graphics = jest.spyOn(q.me().outgoingPackets, 'sendStationaryGraphic');
        const falls: { tick: number; onThem: boolean }[] = [];
        const hits: number[] = [];
        const heard: Observation[] = [];
        for (let tick = 0; tick < 130; tick++) {
            const [health, seen] = [hitpoints(), graphics.mock.calls.length];
            const { observations } = await time.advance(1);
            heard.push(...observations.filter(({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === 1661));
            const fell = graphics.mock.calls.slice(seen).filter(([, id]) => id >= 520 && id <= 523);
            if (fell.length > 0) {
                expect(fell).toHaveLength(40);
                falls.push({ tick, onThem: fell.some(([where]) => (where as Position).equals(q.me().position)) });
            }
            if (hitpoints() < health) {
                expect(health - hitpoints()).toBe(2);
                hits.push(tick);
            }
        }
        graphics.mockRestore();
        expect(falls.length).toBeGreaterThanOrEqual(12);
        // Each is heard from four places, the tick after it is decided, as far as the packet can say: one that says too much the client drops
        expect([falls.length, falls.length - 1]).toContain(heard.length / 4);
        expect(new Set(heard.map(({ radius, volume }) => `${radius} tiles, ${volume} time`))).toEqual(new Set(['15 tiles, 1 time']));
        expect(falls.slice(1).map(({ tick }, index) => tick - falls[index].tick)).toEqual(falls.slice(1).map(() => 10));
        const due = falls.filter(({ onThem, tick }) => onThem && tick + 3 < 130).map(({ tick }) => tick + 3);
        expect(due.length).toBeGreaterThan(0);
        expect(hits).toEqual(due);
    }, 300_000);

    it('costs who dies there ten points and nothing they came with', async () => {
        earn(q.me(), 'graveyard', 15);
        const points = pointsOf(q.me()).graveyard;
        q.give({ [BANANA]: 3 });
        const natures = q.held('rs:nature_rune');
        q.me().skills.setHitpoints(1);
        await q.until(() => at()[2] === 0, 400);
        await time.advance(3);
        expect(at()).toEqual([3363, 3300, 0]);
        expect(points - pointsOf(q.me()).graveyard).toBe(10);
        expect([q.held('rs:nature_rune'), q.held('rs:progress_hat'), q.held(BANANA)]).toEqual([natures, 1, 0]);
        expect(await overlay()).toBe(AXE_OVERLAY);
    }, 600_000);
});
