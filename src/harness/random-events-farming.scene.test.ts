import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { PICTURES, WHEELS } from '@plugins/random-events/capt-arnav.plugin';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The random events of a farmer (plans/server/review/random-events.md): Capt' Arnav and the lock of his chest, opened, tried wrong and
 * left alone; and the head of a rake that flies off.
 */
const FARM = new Position(3056, 3307, 0);
const CHEST = 185;
const UNLOCK = 18;
const KNOCKED_OUT = 2304;

describe("a farmer's random events", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    /** The model in each part of the chest's window, and the words, as the client has been told. */
    const models = new Map<number, number>();

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const arnav = () => scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:capt_arnav');
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const chestIsOpen = (): boolean => me().interfaceState.widgetOpen('screen', CHEST);
    const learns = (seen: Observation[]): void =>
        seen
            .filter(o => o.type === 'message.SetWidgetModel' && Number(o.widgetId) === CHEST)
            .forEach(o => models.set(Number(o.childId), Number(o.modelId)));

    /** Talks to him and hears him out, until the chest is on the screen. */
    const hears = async (): Promise<void> => {
        const found = (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && name === "Capt' Arnav")!;
        await player.click(found.ref, 'Talk-to');
        await goesOn();
    };
    const goesOn = async (): Promise<void> => {
        for (let tick = 0; tick < 60 && !chestIsOpen(); tick++) {
            if ((await talk.text()).includes('Click here to continue')) {
                await talk.click('Click here to continue');
            }
            learns((await time.advance(1)).observations);
        }
        expect(chestIsOpen()).toBe(true);
        learns((await time.advance(1)).observations);
    };
    const presses = async (part: number): Promise<void> => {
        await player.click(`widget:${(CHEST << 16) | part}`);
        learns((await time.advance(2)).observations);
    };
    /** What a wheel should show, by the word beneath it. */
    const wantedOn = async (part: number): Promise<number> => {
        const shown = ((await player.interfaces()).widgets.screen ?? []).find(({ ref }) => ref === `widget:${(CHEST << 16) | part}`);
        return PICTURES.find(({ word }) => word === shown?.text)!.model;
    };
    const turnsAll = async (): Promise<void> => {
        for (const { shows, word, up } of WHEELS) {
            const wanted = await wantedOn(word);
            for (let turn = 0; turn < PICTURES.length && models.get(shows[1]) !== wanted; turn++) {
                const below = models.get(shows[2]);
                await presses(up);
                // What was below has rolled up into the middle
                expect(models.get(shows[1])).toBe(below);
            }
            expect(models.get(shows[1])).toBe(wanted);
        }
    };
    const comes = async (): Promise<void> => {
        expect(bringEvent(me(), 'capt arnav')).toBe(true);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2232 });
        scene.placePlayer({ at: FARM, skills: { hitpoints: 99, farming: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        arnav()?.despawn();
        eventOver(me());
        me().interfaceState.closeAllSlots();
        await time.advance(8);
        me().inventory.clear();
        me().teleport(FARM.copy());
        await time.advance(3);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('are a chest whose wheels are turned to its words, for something of gold', async () => {
        await comes();
        await hears();
        await turnsAll();
        await presses(UNLOCK);
        await talk.until("Ah, well done matey, that's the right combination.");
        const prizes = ['rs:gold_ring', 'rs:gold_necklace', 'rs:gold_bar', 'rs:coins'].map(held);
        expect(prizes.filter(amount => amount > 0)).toHaveLength(1);
        expect(eventWith(me())).toBeUndefined();
        await until(() => arnav() === undefined, 12);
    }, 300_000);

    it('are a blow on the head for one who tries it wrong twice', async () => {
        await comes();
        await hears();
        await presses(UNLOCK);
        await talk.until('Arrr! That be nowhere near close!');
        await goesOn();
        await player.click(`widget:${(CHEST << 16) | UNLOCK}`);
        const seen = await until(() => LANDINGS.some(({ at }) => at.equals(me().position)), 15);
        expect(seen.some(o => o.type === 'self.animation' && Number(o.id) === KNOCKED_OUT)).toBe(true);
        expect(said(seen)).toContain('Captain Arnav hits you over the head.');
        expect(said([...seen, ...(await time.advance(2)).observations])).toContain('You wake up some time later in a strange place ...');
        expect(eventWith(me())).toBeUndefined();
    }, 300_000);

    it('are a captain who wants his treasure still when his chest is let be', async () => {
        await comes();
        await hears();
        me().interfaceState.closeAllSlots();
        const seen = await until(() => me().interfaceState.widgetOpen('chatbox'), 20);
        expect(seen.filter(o => o.type === 'npc.chat').map(o => o.text)).toContain('Arrr! I wants me treasure!');
        await goesOn();
    }, 300_000);

    it('are the head of a rake that flies off, and goes back on its handle', async () => {
        me().giveItem(gameId('rs:rake'));
        expect(bringEvent(me(), 'rake head', { work: 'farming', tool: 'rs:rake' })).toBe(true);
        await time.advance(4);
        expect([held('rs:rake'), held('rs:rake_handle')]).toEqual([0, 1]);
        const head = (await player.look(10)).groundItems.find(({ id }) => id === gameId('rs:rake_head'))!;
        await player.click(head.ref, 'Take');
        await until(() => held('rs:rake_head') === 1, 15);
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId('rs:rake_head'))}`, 'Use');
        await time.advance(1);
        const handle = `item:${me().inventory.findIndex(gameId('rs:rake_handle'))}`;
        const { menu } = await player.menuFor(handle);
        await player.click(handle, menu.find(({ option }) => option.startsWith('Use'))!.option);
        await until(() => held('rs:rake') === 1, 5);
        expect([held('rs:rake_handle'), held('rs:rake_head')]).toEqual([0, 0]);
    }, 300_000);
});
