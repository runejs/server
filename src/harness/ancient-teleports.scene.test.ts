import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { setSpellbook } from '@plugins/combat/core/spellbook';
import { endTeleblock, teleblock } from '@plugins/combat/core/teleblock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * The Ancient book's eight teleports, cast from its own tab: the runes the 435's book asks for, the experience, the place, and the
 * look, sound and four ticks of OSRS's sixteen recorded casts.
 */
const BOOK = 193;
const CAST = 1979;
const BLOCK_TELEPORT = 197;
const START = { x: 3222, y: 3218 };
const SPELLS: [string, number, number, Record<string, number>, [number, number]][] = [
    ['Paddewwa', 179, 54, { 'rs:law_rune': 2, 'rs:fire_rune': 1, 'rs:air_rune': 1 }, [3097, 9882]],
    ['Senntisten', 189, 60, { 'rs:law_rune': 2, 'rs:soul_rune': 1 }, [3321, 3336]],
    ['Kharyrll', 197, 66, { 'rs:law_rune': 2, 'rs:blood_rune': 1 }, [3494, 3473]],
    ['Lassar', 205, 72, { 'rs:law_rune': 2, 'rs:water_rune': 4 }, [3004, 3470]],
    ['Dareeyak', 213, 78, { 'rs:law_rune': 2, 'rs:fire_rune': 3, 'rs:air_rune': 2 }, [2968, 3696]],
    ['Carrallangar', 223, 84, { 'rs:law_rune': 2, 'rs:soul_rune': 2 }, [3158, 3666]],
    ['Annakarl', 231, 90, { 'rs:law_rune': 2, 'rs:blood_rune': 2 }, [3288, 3888]],
    ['Ghorrock', 239, 96, { 'rs:law_rune': 2, 'rs:water_rune': 8 }, [2976, 3872]],
];

describe('the Ancient teleports', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const give = (runes: Record<string, number>) => {
        self().inventory.clear();
        for (const [key, amount] of Object.entries(runes)) {
            self().giveItem({ itemId: gameId(key), amount });
        }
    };
    const click = async (button: number) => {
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(BOOK << 16) | button}`);
    };
    const from = (x: number, y: number) => Math.max(Math.abs(self().position.x - x), Math.abs(self().position.y - y));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 193 });
        scene.placePlayer({ at: START, skills: { magic: 99 } });
        ({ player, time } = await scene.begin());
        setSpellbook(self(), 'ancient');
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    beforeEach(() => goTo(START.x, START.y));

    it.each(SPELLS)(
        '%s takes its runes and lands where it should, four ticks after the cast shows',
        async (_, button, level, runes, [x, y]) => {
            give(runes);
            trainedTo(self(), 'magic', level);
            const before = self().skills.magic.exp;
            await click(button);
            const sounds = jest.spyOn(self().outgoingPackets, 'playSound');
            let shown = -1;
            let arrived = -1;
            for (let tick = 0; tick < 10 && arrived === -1; tick++) {
                const { observations } = await time.advance(1);
                if (observations.some(o => o.type === 'self.animation' && o.id === CAST)) {
                    shown = tick;
                }
                if (shown !== -1 && observations.some(o => o.type === 'self.moved')) {
                    arrived = tick;
                }
            }
            const gained = self().skills.magic.exp - before;
            trainedTo(self(), 'magic', 99);
            expect([shown !== -1, arrived - shown]).toEqual([true, 4]);
            expect(sounds.mock.calls[0].slice(0, 2)).toEqual([BLOCK_TELEPORT, 15]);
            sounds.mockRestore();
            expect(from(x, y)).toBeLessThanOrEqual(2);
            expect(gained).toBeCloseTo(level + 10);
            expect(self().inventory.items.filter(Boolean)).toEqual([]);
            await time.advance(2);
            expect((await player.look(0)).self.position).toEqual({ x: self().position.x, y: self().position.y });
        },
    );

    it('takes one who came to Canifis by it, and has not the Agility for the way out on foot, away again', async () => {
        trainedTo(self(), 'agility', 64);
        give({ 'rs:law_rune': 4, 'rs:blood_rune': 1, 'rs:soul_rune': 1 });
        await click(197);
        await time.advance(8);
        expect(from(3494, 3473)).toBeLessThanOrEqual(2);
        await click(189);
        await time.advance(8);
        expect(from(3321, 3336)).toBeLessThanOrEqual(2);
        expect(self().inventory.items.filter(Boolean)).toEqual([]);
    });

    it('wants the level and the runes', async () => {
        give({ 'rs:law_rune': 2 });
        await click(189);
        await time.advance(6);
        expect(await chat()).toContain('You do not have enough Soul Runes to cast this spell.');
        trainedTo(self(), 'magic', 59);
        give({ 'rs:law_rune': 2, 'rs:soul_rune': 1 });
        await click(189);
        await time.advance(6);
        trainedTo(self(), 'magic', 99);
        expect(await chat()).toContain('Your Magic level is not high enough for this spell.');
        expect([from(START.x, START.y), self().inventory.amount(gameId('rs:law_rune'))]).toEqual([0, 2]);
    });

    it.each([
        ['a Tele Block', 'A teleport block has been cast on you.', [3100, 3600]],
        ['the Wilderness past level 20', "You can't use this teleport after level 20 wilderness.", [3100, 3680]],
    ] as [string, string, [number, number]][])('is stopped by %s, for no runes', async (what, line, [x, y]) => {
        await goTo(x, y);
        give({ 'rs:law_rune': 2, 'rs:soul_rune': 1 });
        if (what === 'a Tele Block') {
            teleblock(self(), self());
        }
        await click(189);
        await time.advance(6);
        endTeleblock(self());
        expect(await chat()).toContain(line);
        expect([from(x, y), self().inventory.amount(gameId('rs:law_rune'))]).toEqual([0, 2]);
    });
});
