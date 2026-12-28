import { readFileSync } from 'fs';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { itemsHeldBy } from '@plugins/world/held-items';
import { CHEST_SIDE, CHEST_WINDOW, partyChest } from '@plugins/world/party-room/chest';
import { KNIGHT, PETE } from '@plugins/world/party-room/knights';
import { worldFile } from '@plugins/world/world-file';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * The Party Room of Seers' Village: Lost City 377's game_partyroom, and the film Ve5UF8B3BMw (16 August 2006), whose words the lever's
 * menu and price are.
 */
describe('the Party Room', () => {
    /** The server answers a click in a window a tick later, and two clients take a little longer to show it (as in the trade's scene). */
    const CLICK_TICKS = 4;
    const LEVER = { x: 2729, y: 3469 };
    const BEFORE_IT = { x: 2731, y: 3469 };
    const CHEST = { x: 2729, y: 3470 };
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    /** The one who gives; the first bursts. */
    let giver: ReturnType<typeof quester>;

    const balloons = (): LandscapeObject[] => {
        const found = new Set<LandscapeObject>();
        for (let x = 2724; x <= 2752; x++) {
            for (let y = 3456; y <= 3480; y++) {
                q.me()
                    .instance.getTileModifications(new Position(x, y, 0))
                    .mods.spawnedObjects.filter(({ objectId }) => objectId >= 115 && objectId <= 122)
                    .forEach(balloon => found.add(balloon));
            }
        }
        return [...found];
    };
    const offered = (): number => itemsHeldBy(giver.me(), 'party:offer').length;
    /** The giver chooses from the menu of a slot of the pack beside the chest; gives what came of it, for a test that fails. */
    const picks = async (channel: PlayerChannel, slot: number, option: string): Promise<string> => {
        const { widgets } = await channel.interfaces();
        const pack = Object.values(widgets)
            .flat()
            .find(widget => widget?.id === CHEST_SIDE.widgetId << 16);
        if (!pack) {
            throw new Error(`No pack beside the chest: ${JSON.stringify(Object.keys(widgets))}`);
        }
        const { clicked } = await channel.menuPick(pack.x + (slot % 4) * 42 + 16, pack.y + Math.floor(slot / 4) * 36 + 16, option);
        const { interfaceState } = giver.me();
        const wasOpen = interfaceState.widgetOpen('screen', CHEST_WINDOW.widgetId);
        const [, theirs] = await time.advanceAll(CLICK_TICKS);
        const told = theirs.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
        const isOpen = interfaceState.widgetOpen('screen', CHEST_WINDOW.widgetId);
        return `${clicked.text}; told [${told.join(' | ')}]; the chest open before ${wasOpen}, after ${isOpen}`;
    };
    const knights = () => scene.world.findNpcsByKey(KNIGHT).filter(npc => npc.exists);
    const pulls = async (...choices: string[]): Promise<string> => {
        await q.goTo(BEFORE_IT);
        await q.clicks(2416, LEVER, 'Pull');
        return talkThrough(player, time, choices, 40);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2416, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BEFORE_IT });
        scene.placeSecondPlayer({ at: { x: 2730, y: 3471 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        q = quester(scene, player, time);
        giver = quester(Object.create(scene, { username: { value: scene.secondUsername } }) as Scene, second, time);
        await time.advance(2);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells one with too little money the price, and no more', async () => {
        q.give({ 'rs:coins': 999 });
        const said = await pulls('Balloon Bonanza.');
        expect(said).toContain('Nightly Dance.');
        expect(said).toContain('No action.');
        expect(said).toContain('Balloon Bonanza costs 1000 coins.');
        expect(said).not.toContain('Continue?');
        expect([q.held('rs:coins'), balloons().length]).toEqual([999, 0]);
    }, 120_000);

    it('takes nothing for a No, nor for no action', async () => {
        q.give({ 'rs:coins': 1000 });
        expect(await pulls('Balloon Bonanza.', 'No.')).toContain('Continue?');
        await pulls('No action.');
        expect([q.held('rs:coins'), balloons().length]).toEqual([1000, 0]);
    }, 120_000);

    it('has six knights dance and one of them sing for 500 coins, and Pete have the last word', async () => {
        q.give({ 'rs:coins': 1200 });
        await pulls('Nightly Dance.', 'Yes.');
        await q.until(() => knights().length > 0, 5);
        expect(q.held('rs:coins')).toBe(700);
        expect(knights().map(({ position }) => position.x)).toEqual([2735, 2736, 2737, 2738, 2739, 2740]);
        const [, , singer] = knights();
        const sung: Observation[] = [];
        await q.clicks(2416, LEVER, 'Pull');
        expect(await talkThrough(player, time, ['Nightly Dance.', 'Yes.'], 25)).toContain('The party room knights are already here!');
        expect(q.held('rs:coins')).toBe(700);
        for (let tick = 0; tick < 60 && knights().length > 0; tick++) {
            sung.push(...(await time.advance(1)).observations.filter(({ type }) => type === 'npc.chat'));
        }
        expect(knights()).toHaveLength(0);
        expect(sung.some(({ index, text }) => index === singer.worldIndex && text === 'Like a party animal in the groove')).toBe(true);
        expect(sung.some(({ text }) => text === 'The party room is a silly place!')).toBe(true);
    }, 180_000);

    it('takes what one player gives, eight things at a time and for good, and shows it to the other', async () => {
        const [SWORD, COINS] = ['rs:bronze_sword', 'rs:coins'];
        giver.me().inventory.clear();
        giver.give({ [SWORD]: 9, [COINS]: 5000 });
        await giver.goTo({ x: 2730, y: 3470 });
        await giver.clicks(2417, CHEST, 'Open');
        await time.advance(4);
        await giver.clicks(2418, CHEST, 'Deposit');
        await time.advance(3);
        await q.goTo({ x: 2730, y: 3471 });
        await q.clicks(2418, CHEST, 'Deposit');
        await time.advance(3);

        // All nine swords, of which eight fit the row; then nothing more does
        const swords = await picks(second, 0, 'Deposit-All');
        expect([swords, giver.held(SWORD), offered()]).toEqual([swords, 1, 8]);
        const coins = await picks(second, 9, 'Deposit-All');
        expect([coins, giver.held(COINS), offered()]).toEqual([coins, 5000, 8]);
        await second.click(`widget:${(CHEST_WINDOW.widgetId << 16) | CHEST_WINDOW.accept}`);
        await time.advance(CLICK_TICKS);
        expect([offered(), partyChest().count, giver.held(SWORD)]).toEqual([0, 8, 1]);
        const window = Object.values((await player.interfaces()).widgets).flat();
        const seen = window.find(widget => widget?.id === ((CHEST_WINDOW.widgetId << 16) | CHEST_WINDOW.chest))?.items ?? [];
        expect(seen.filter(item => item?.id === gameId('rs:bronze_sword'))).toHaveLength(8);

        // Offered and not accepted, it comes back as the window shuts
        await picks(second, 9, 'Deposit-All');
        expect([giver.held(COINS), offered()]).toEqual([0, 1]);
        giver.me().interfaceState.closeAllSlots();
        await time.advance(1);
        expect([giver.held(COINS), offered(), partyChest().count]).toEqual([5000, 0, 8]);
        // Written with everybody's saves, and with nothing else
        expect(giver.me().save()).toBe(true);
        expect(JSON.parse(readFileSync(worldFile('party-room.json'), 'utf8')).items.filter(Boolean)).toHaveLength(8);
    }, 240_000);

    it('brings down 200 balloons under the roof for 1,000 coins, which burst under whoever stamps on them', async () => {
        q.give({ 'rs:coins': 1000 });
        await pulls('Balloon Bonanza.', 'Yes.');
        await q.until(() => balloons().length > 0, 8);
        expect(q.held('rs:coins')).toBe(0);
        // The first are gone again before the last find a free tile: counted as they come
        const ever = new Set<LandscapeObject>();
        const comesDown = async (ticks: number): Promise<void> => {
            for (let tick = 0; tick < ticks; tick++) {
                const lying = balloons();
                // One tile holds one balloon
                expect(new Set(lying.map(({ x, y }) => `${x},${y}`)).size).toBe(lying.length);
                lying.forEach(balloon => ever.add(balloon));
                await time.advance(1);
            }
        };
        await comesDown(40);

        const down = balloons();
        const { x, y } = q.me().position;
        const [near] = down.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
        await q.clicks(near.objectId, near, 'Burst');
        const seen = await q.until(() => !balloons().includes(near), 20);
        seen.push(...(await time.advance(3)).observations);
        expect(balloons()).not.toContain(near);
        expect([q.me().position.x, q.me().position.y]).toEqual([near.x, near.y]);
        expect(seen.some(({ type, id }) => type === 'self.animation' && id === 794)).toBe(true);

        /** Whatever lies there, before it goes: a thing lies a hundred ticks, and the search for a balloon to be seen may last longer. */
        const takes = async (): Promise<void> => {
            const lying = (await player.look(6)).groundItems.find(({ id }) => id === gameId('rs:bronze_sword'));
            if (lying) {
                await player.click(lying.ref, 'Take').catch(() => undefined);
                await comesDown(3);
            }
        };
        // One who bursts them all finds what the other gave
        for (let burst = 0; burst < 90 && partyChest().count > 0; burst++) {
            const { x: atX, y: atY } = q.me().position;
            const nearest = balloons().sort((a, b) => Math.hypot(a.x - atX, a.y - atY) - Math.hypot(b.x - atX, b.y - atY));
            if (!nearest.length) {
                break;
            }
            // One may lie hidden behind others from every side: then the next
            for (const next of nearest.slice(0, 4)) {
                const isClicked = await q.clicks(next.objectId, next, 'Burst').then(
                    () => true,
                    () => false,
                );
                if (isClicked) {
                    break;
                }
                await takes();
            }
            await comesDown(4);
            await takes();
        }
        const found = q.held('rs:bronze_sword');
        expect(found).toBeGreaterThan(0);
        // One may have been left lying for the next balloon's sake, and is none the less there
        const left = (await player.look(20)).groundItems.filter(({ id }) => id === gameId('rs:bronze_sword'));
        expect(found + left.length + partyChest().count).toBe(8);
        await comesDown(480);
        // Four tries a tick until there are 200, as in Lost City 377: the last tick may bring up to three more
        expect(ever.size).toBeGreaterThanOrEqual(200);
        expect(ever.size).toBeLessThanOrEqual(203);
        expect(balloons()).toHaveLength(0);
    }, 600_000);

    it('has Pete go to the chest every ten minutes, lift its lid and throw out what is no good', async () => {
        const chest = partyChest();
        const rubbish = gameId('rs:bronze_dagger');
        chest.takesIn([{ itemId: rubbish, amount: 1 }]);
        const [pete] = scene.world.findNpcsByKey(PETE);
        // By the wall, out of his way: a walk ends at whoever stands in it
        await q.goTo({ x: 2729, y: 3467 });
        const said: { tick: number; text: string; stood: string }[] = [];
        const places: string[] = [];
        for (let tick = 0; tick < 1_100 && said.length < 2; tick++) {
            // Where he stands as the tick begins
            places.push(`${pete.position.x},${pete.position.y}`);
            const { observations } = await time.advance(1);
            const words = observations.filter(({ type, index }) => type === 'npc.chat' && index === pete.worldIndex);
            said.push(...words.map(({ text }) => ({ tick, text: String(text), stood: `${pete.position.x},${pete.position.y}` })));
        }
        const [looks, judges] = said;
        expect(looks).toMatchObject({ text: "Right, let's have a look.", stood: '2730,3470' });
        expect(judges.tick - looks.tick).toBe(7);
        // He stays until he has judged, and may stroll off in that very tick
        expect(new Set(places.slice(looks.tick + 1, judges.tick + 1))).toEqual(new Set(['2730,3470']));
        expect(['No good!', 'Tut tut!', 'Reject!', 'Chaff!', 'Pfft!']).toContain(judges.text);
        await time.advance(1);
        const { entities, groundItems } = await player.look(8);
        expect(entities.some(({ type, id, at }) => type === 'object' && id === 2418 && at.x === CHEST.x && at.y === CHEST.y)).toBe(true);
        expect(groundItems.some(({ id }) => id === rubbish)).toBe(true);
        expect(chest.items.some(item => item?.itemId === rubbish)).toBe(false);
    }, 600_000);
});
