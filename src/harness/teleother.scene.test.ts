import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { endTeleblock, teleblock } from '@plugins/combat/core/teleblock';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Teleother between two players, each through their own client: the question the other is asked, their answer, and what keeps them
 * from being asked, in the words of a film of 22 July 2006 (YouTube, TaeFofClFoM).
 */
const SPELLBOOK = 192;
const LUMBRIDGE = 511;
const FALADOR = 521;
const CAMELOT = 541;
const QUESTION = 326;
const ACCEPT = 97;
const DECLINE = 99;
const FIRST = { x: 3090, y: 3500 };
const SECOND = { x: 3093, y: 3500 };
const RUNES = { 'rs:soul_rune': 10, 'rs:law_rune': 10, 'rs:earth_rune': 10, 'rs:water_rune': 10 };

describe('Teleother', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    const caster = () => scene.world.findPlayer(scene.username)!;
    const other = () => scene.world.findPlayer(scene.secondUsername)!;
    const said = async (channel: PlayerChannel) => (await channel.look(1)).chat.map(line => line.text);
    const held = (key: string) => caster().inventory.amount(gameId(key));

    const point = async (button: number) => {
        await player.openTab(6);
        await time.advance(1);
        await player.scroll(`widget:${(SPELLBOOK << 16) | button}`);
        await player.click(`widget:${(SPELLBOOK << 16) | button}`);
        const target = (await player.look(8)).entities.find(
            ({ type, name }) => type === 'player' && name?.toLowerCase() === scene.secondUsername,
        )!;
        await player.click(target.ref, 'Cast');
    };
    const cast = async (button: number, ticks = 3): Promise<Observation[]> => {
        await point(button);
        return (await time.advance(ticks)).observations;
    };
    const asked = () => other().interfaceState.widgetOpen('screen', QUESTION);
    const answer = async (child: number, ticks = 6) => {
        await second.click(`widget:${(QUESTION << 16) | child}`);
        await time.advance(ticks);
    };
    const place = async (x = SECOND.x, y = SECOND.y, casterX = FIRST.x) => {
        other().interfaceState.closeAllSlots();
        caster().teleport(new Position(casterX, y, 0));
        other().teleport(new Position(x, y, 0));
        caster().inventory.clear();
        for (const [key, amount] of Object.entries(RUNES)) {
            caster().giveItem({ itemId: gameId(key), amount });
        }
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 326 });
        scene.placePlayer({ at: FIRST, skills: { magic: 99 } });
        scene.placeSecondPlayer({ at: SECOND, skills: { magic: 99 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    beforeEach(() => place());

    it.each([
        ['Lumbridge', LUMBRIDGE, 84, { 'rs:soul_rune': 1, 'rs:law_rune': 1, 'rs:earth_rune': 1 }, [3221, 3218]],
        ['Falador', FALADOR, 92, { 'rs:soul_rune': 1, 'rs:law_rune': 1, 'rs:water_rune': 1 }, [2965, 3378]],
        ['Camelot', CAMELOT, 100, { 'rs:soul_rune': 2, 'rs:law_rune': 1 }, [2757, 3478]],
    ] as [string, number, number, Record<string, number>, [number, number]][])(
        'asks whether they will go to %s, and takes them there when they accept',
        async (name, button, experience, cost, [x, y]) => {
            const before = caster().skills.magic.exp;
            const seen = await cast(button);
            expect(seen.some(o => o.type === 'self.animation' && o.id === 1818)).toBe(true);
            expect(caster().skills.magic.exp - before).toBeCloseTo(experience);
            for (const [key, amount] of Object.entries(cost)) {
                expect([key, held(key)]).toEqual([key, 10 - amount]);
            }
            const texts = JSON.stringify((await second.interfaces()).widgets);
            expect(texts).toContain('...wants to teleport you to...');
            expect(texts).toContain(caster().displayName);
            expect(texts).toContain(name);
            await answer(ACCEPT);
            expect(Math.max(Math.abs(other().position.x - x), Math.abs(other().position.y - y))).toBeLessThanOrEqual(2);
            expect(caster().position.x).toBe(FIRST.x);
        },
    );

    it('leaves them there when they decline, the runes gone all the same', async () => {
        await cast(LUMBRIDGE);
        await answer(DECLINE);
        expect([asked(), other().position.x, held('rs:law_rune')]).toEqual([false, SECOND.x, 9]);
    });

    it('asks nobody without Accept Aid, for no runes', async () => {
        other().settings.acceptAidEnabled = false;
        await cast(LUMBRIDGE);
        other().settings.acceptAidEnabled = true;
        expect(await said(player)).toContain("That player won't let you teleport them.");
        expect([asked(), held('rs:law_rune')]).toEqual([false, 10]);
    });

    it('says one who is being asked already is busy, for no runes', async () => {
        await cast(LUMBRIDGE, 7);
        expect(asked()).toBe(true);
        await cast(LUMBRIDGE);
        expect(await said(player)).toContain('That player is busy.');
        expect(held('rs:law_rune')).toBe(9);
    });

    it('waits five ticks between one cast and the next', async () => {
        const casts: number[] = [];
        await point(LUMBRIDGE);
        for (let tick = 0; tick < 12; tick++) {
            const law = held('rs:law_rune');
            await time.advance(1);
            if (held('rs:law_rune') < law) {
                casts.push(tick);
                if (casts.length === 1) {
                    other().interfaceState.closeAllSlots();
                    const clicked = casts[0];
                    await point(LUMBRIDGE);
                    // Pointing at them takes a tick of its own
                    tick = clicked + 1;
                }
            }
        }
        expect(casts[1] - casts[0]).toBe(5);
    });

    it.each([
        ['a Tele Block', 'A teleport block has been cast on you.', 3600],
        ['the Wilderness past level 20', "You can't use this teleport after level 20 wilderness.", 3680],
    ] as [string, string, number][])('keeps one who accepts under %s where they are', async (what, line, y) => {
        await place(SECOND.x, y);
        if (what === 'a Tele Block') {
            teleblock(other(), caster());
        }
        await cast(LUMBRIDGE);
        await answer(ACCEPT);
        endTeleblock(other());
        expect(await said(second)).toContain(line);
        expect([other().position.x, other().position.y]).toEqual([SECOND.x, y]);
    });
});
