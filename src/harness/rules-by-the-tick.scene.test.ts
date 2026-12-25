import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { Position } from '@engine/world/position';
import { inCombat, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Entry, keepJournal, lastOf, ticksOf } from './util/journal';

/**
 * What the game does in which tick, whatever the content, measured from 330 recordings of OSRS: a level gained, a pocket picked, an item
 * used on a person or on another item, the choice in the box that opens, and a trade. Counted from the tick of the player's last step, or
 * from the one that takes their click.
 */
const START = new Position(3222, 3218, 0);
const PICKS = 881;
const CUTS_LOGS = 1248;
const FIRE = 2732;
const PICKPOCKET_TRIES = 25;
/** Make 1 of the first thing: arrow shafts in the box of four choices, and the sapphire's in the box of one. */
const MAKES_SHAFTS = (305 << 16) | 9;
const MAKES_ALL_SAPPHIRES = (309 << 16) | 5;
const OFFER_SCREEN = 335;
const OFFER_ACCEPT = `widget:${(OFFER_SCREEN << 16) | 96}`;
const CONFIRM_SCREEN = 334;
const CONFIRM_ACCEPT = `widget:${(CONFIRM_SCREEN << 16) | 101}`;

describe('what comes in which tick', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let journal: Entry[];
    let theirs: Entry[];

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const them = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    const until = async (done: () => boolean, ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const holds = async (...keys: string[]): Promise<void> => {
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        keys.forEach(key => me().giveItem(gameId(key)));
        await player.openTab(3);
        await time.advance(1);
    };
    /** Uses an item of the pack on whatever that is; the page is new from the second click on. */
    const uses = async (key: string, ref: string): Promise<void> => {
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(ref);
        journal.splice(0);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
    };
    const stands = (key: string, tiles: number): Promise<Npc> =>
        scene.world.spawnNpc(key, new Position(START.x + tiles, START.y, 0), 'WEST', 0, me().instance, { respawn: false });
    const goesBack = async (): Promise<void> => {
        me().teleport(START.copy());
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1911 });
        scene.placePlayer({ at: START, skills: { hitpoints: 50, thieving: 40, cooking: 50, strength: 60, attack: 20, crafting: 50 } });
        scene.placeSecondPlayer({ at: { x: START.x, y: START.y - 1 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        journal = keepJournal(me());
        theirs = keepJournal(them());
        await time.advance(2);
    }, 300_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        await goesBack();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    /** Leaves a skill a tenth of a point short of its next level. */
    const nearlyThere = (skill: 'attack' | 'cooking' | 'smithing'): void => {
        const { skills } = me();
        skills.setExp(skill, skills.getExpForLevel(skills[skill].levelForExp + 1) - 0.1);
        journal.splice(0);
    };
    /** Of a level gained: the ticks of its line, its jingle, its box and its fireworks, counted from the experience that gave it. */
    const levelComes = (skill: string): number[] => {
        const [line] = ticksOf(journal, 'line', `you just advanced`);
        const [experience] = ticksOf(journal, 'experience', skill);
        const jingle = ticksOf(journal, 'jingle')[0];
        const box = ticksOf(journal, 'opens').filter(tick => tick >= line)[0];
        const fireworks = ticksOf(journal, 'graphic', gfxIds.levelUpFireworks)[0];
        return [line, jingle, box, fireworks].map(tick => tick - experience);
    };
    const hasAdvanced = (): boolean => ticksOf(journal, 'graphic', gfxIds.levelUpFireworks).length > 0;

    it('WR-11: a level by a blow is told, heard, boxed and seen in one tick, one or two after the experience', async () => {
        const chicken = await stands('rs:chicken', 1);
        nearlyThere('attack');
        await clickInView(player, time, `npc:${chicken.worldIndex}`, 'Attack');
        await until(hasAdvanced, 60);
        const comes = levelComes('attack');
        expect(new Set(comes).size).toBe(1);
        expect([1, 2]).toContain(comes[0]);
        chicken.despawn();
        await until(() => !inCombat(me()), 20);
    }, 300_000);

    it('WR-11: and so is one by cooking', async () => {
        const fire = { objectId: FIRE, x: START.x + 1, y: START.y, level: 0, type: 10, orientation: 0 } as LandscapeObject;
        me().instance.spawnGameObject(fire);
        await holds('rs:raw_shrimp');
        nearlyThere('cooking');
        await uses('rs:raw_shrimp', `object:${FIRE}@${fire.x},${fire.y}`);
        await until(hasAdvanced, 20);
        const comes = levelComes('cooking');
        me().instance.despawnGameObject(fire);
        expect(new Set(comes).size).toBe(1);
        expect([1, 2]).toContain(comes[0]);
    }, 300_000);

    it("WR-11: and one by a lamp, once the lamp's own words are clicked away", async () => {
        await holds('rs:lamp');
        const { widgetId, confirm, skills } = widgets.skillChoice as {
            widgetId: number;
            confirm: number;
            skills: { skill: string; button: number }[];
        };
        await player.click('item:0', 'Rub');
        await time.advance(2);
        await player.click(`widget:${(widgetId << 16) | skills.find(({ skill }) => skill === 'smithing')!.button}`);
        await time.advance(2);
        nearlyThere('smithing');
        await player.click(`widget:${(widgetId << 16) | confirm}`);
        await time.advance(3);
        expect(hasAdvanced()).toBe(false);
        const words = Object.values((await player.interfaces()).widgets)
            .flat()
            .find(widget => widget?.text === 'Click here to continue')!;
        await player.click(words.ref);
        await until(hasAdvanced, 6);
        const comes = levelComes('smithing');
        expect(new Set(comes).size).toBe(1);
        expect(ticksOf(journal, 'graphic', gfxIds.levelUpFireworks)[0] - lastOf(journal, 'click')!).toBeLessThanOrEqual(2);
    }, 300_000);

    it('WR-12: a pocket is tried in the tick of the last step, had or not in the next, and one who is caught is hurt two after that', async () => {
        const man = await stands('rs:man', 5);
        const had: number[][] = [];
        const caught: number[][] = [];
        for (let tried = 0; tried < PICKPOCKET_TRIES && (had.length < 3 || caught.length < 3); tried++) {
            setHitpoints(me(), maxHitpointsOf(me()));
            await goesBack();
            journal.splice(0);
            await clickInView(player, time, `npc:${man.worldIndex}`, 'Pickpocket');
            await until(() => ticksOf(journal, 'line', 'You pick the').length + ticksOf(journal, 'line', 'been stunned').length > 0, 15);
            const step = lastOf(journal, 'step')!;
            const sinceStep = (ticks: number[]): number => ticks[0] - step;
            const attempt = sinceStep(ticksOf(journal, 'line', 'You attempt to pick'));
            if (ticksOf(journal, 'line', 'been stunned').length > 0) {
                caught.push([
                    attempt,
                    sinceStep(ticksOf(journal, 'line', 'You fail to pick')),
                    sinceStep(ticksOf(journal, 'line', 'been stunned')),
                    // In 262 recorded failures the hand is never seen to go out
                    ticksOf(journal, 'gesture', PICKS).length,
                ]);
                await time.advance(12);
            } else {
                had.push([attempt, sinceStep(ticksOf(journal, 'line', 'You pick the')), sinceStep(ticksOf(journal, 'gesture', PICKS))]);
            }
        }
        man.despawn();
        expect(Math.min(had.length, caught.length)).toBeGreaterThan(0);
        expect(had).toEqual(had.map(() => [0, 1, 1]));
        expect(caught).toEqual(caught.map(() => [0, 1, 3, 0]));
    }, 600_000);

    it('WR-13: an item used on somebody who has something to say is answered in the tick of the last step', async () => {
        const barmaid = await stands('rs:kaylee', 5);
        await holds('rs:beer_glass');
        await uses('rs:beer_glass', `npc:${barmaid.worldIndex}`);
        await until(() => ticksOf(journal, 'opens').length > 0, 15);
        expect(ticksOf(journal, 'step').length).toBeGreaterThan(0);
        expect(ticksOf(journal, 'opens')[0]).toBe(lastOf(journal, 'step'));
        barmaid.despawn();
    }, 300_000);

    it('WR-15 and 16: a box of what to make opens in the tick of the click, and shuts in that of the choice, with the first cut of a log', async () => {
        await holds('rs:knife', 'rs:logs');
        await uses('rs:knife', 'item:1');
        await until(() => ticksOf(journal, 'opens').length > 0, 5);
        expect(ticksOf(journal, 'opens')[0]).toBe(lastOf(journal, 'click'));
        await time.advance(1);
        journal.splice(0);
        await player.click(`widget:${MAKES_SHAFTS}`);
        await until(() => ticksOf(journal, 'gesture', CUTS_LOGS).length > 0, 5);
        const choice = ticksOf(journal, 'click')[0];
        expect([ticksOf(journal, 'shuts')[0], ticksOf(journal, 'gesture', CUTS_LOGS)[0]]).toEqual([choice, choice]);
    }, 300_000);

    it('WR-15 and 16: and with the first cut of a gem a tick later', async () => {
        await holds('rs:chisel', 'rs:uncut_sapphire', 'rs:uncut_sapphire');
        await uses('rs:chisel', 'item:1');
        await until(() => ticksOf(journal, 'opens').length > 0, 5);
        expect(ticksOf(journal, 'opens')[0]).toBe(lastOf(journal, 'click'));
        await time.advance(1);
        journal.splice(0);
        await player.click(`widget:${MAKES_ALL_SAPPHIRES}`);
        await until(() => ticksOf(journal, 'gesture').length > 0, 5);
        const choice = ticksOf(journal, 'click')[0];
        expect([ticksOf(journal, 'shuts')[0], ticksOf(journal, 'gesture')[0]]).toEqual([choice, choice + 1]);
    }, 300_000);

    it('WR-17: a trade is told and opened for both in the tick of the click, and "Accepted trade." comes as its windows shut', async () => {
        them().teleport(new Position(START.x + 1, START.y, 0));
        await time.advance(3);
        const seenBy = async (channel: PlayerChannel, name: string): Promise<string> =>
            (await channel.look(3)).entities.find(entity => entity.type === 'player' && entity.name?.toLowerCase() === name)!.ref;
        journal.splice(0);
        await player.click(await seenBy(player, scene.secondUsername), 'Trade with');
        await until(() => ticksOf(journal, 'line', 'Sending trade offer...').length > 0, 5);
        expect(ticksOf(journal, 'line', 'Sending trade offer...')[0]).toBe(ticksOf(journal, 'click')[0]);
        await time.advance(2);

        journal.splice(0);
        theirs.splice(0);
        await second.click(await seenBy(second, scene.username), 'Trade with');
        await until(() => ticksOf(theirs, 'opens', OFFER_SCREEN).length > 0, 5);
        const answered = ticksOf(theirs, 'click')[0];
        expect(ticksOf(theirs, 'line', 'Sending trade offer...')).toEqual([answered]);
        expect([ticksOf(theirs, 'opens', OFFER_SCREEN)[0], ticksOf(journal, 'opens', OFFER_SCREEN)[0]]).toEqual([answered, answered]);

        await time.advance(2);
        for (const accept of [OFFER_ACCEPT, CONFIRM_ACCEPT]) {
            for (const channel of [player, second]) {
                journal.splice(0);
                theirs.splice(0);
                await channel.click(accept);
                await time.advance(3);
            }
        }
        const last = ticksOf(theirs, 'click')[0];
        for (const page of [journal, theirs]) {
            expect([ticksOf(page, 'shuts', CONFIRM_SCREEN), ticksOf(page, 'line', 'Accepted trade.')]).toEqual([[last], [last]]);
        }
    }, 300_000);
});
