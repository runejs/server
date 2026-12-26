import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { leaveRoom } from './util/leave-room';

/**
 * The beekeeper's hive (plans/server/review/random-events.md, part 11): put together by the window's own arrows, and put together wrong,
 * which costs the player the way back and nothing else.
 */
const FIELD = new Position(3222, 3218, 0);
const HIVE = 420;
const UP = 1;
const DOWN = 2;
const BUILD = 3;
const LEFT = 4;
const RIGHT = 5;
/** The lid down to the legs: what is clicked, and the layer that moves. */
const PARTS = [
    [10, 14],
    [11, 17],
    [12, 15],
    [13, 16],
];
const COLUMNS = [30, 187, 343];
const ROWS = [4, 56, 104, 156];

describe("the beekeeper's hive", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const until = async (done: () => boolean, ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const press = async (child: number): Promise<void> => {
        await player.click(`widget:${(HIVE << 16) | child}`);
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2223 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
        me().giveItem({ itemId: gameId('rs:coins'), amount: 250 });
    });

    afterAll(async () => {
        await scene.destroy();
    });

    /** As far as the window, and where each part lies, by what the client is told. */
    const toTheHive = async (): Promise<{ column: number; row: number }[]> => {
        const moved = jest.spyOn(me().outgoingPackets, 'moveWidgetChild');
        expect(bringEvent(me(), 'beekeeper', { work: 'flax' })).toBe(true);
        await until(() => !inTheWorld(), 14);
        await talk.until('I need some help building a new hive for my bees.', 8);
        await talk.through([]);
        await until(() => me().interfaceState.widgetOpen('screen', HIVE), 5);
        await time.advance(1);
        const places = PARTS.map(([, layer]) => {
            const [, , x, y] = moved.mock.calls.filter(([widget, child]) => widget === HIVE && child === layer).at(-1)!;
            return { column: COLUMNS.indexOf(x), row: ROWS.indexOf(y) };
        });
        moved.mockRestore();
        return places;
    };

    it('is built with the arrows, for some flax', async () => {
        const places = await toTheHive();
        for (const [part, { column, row }] of places.entries()) {
            await press(PARTS[part][0]);
            await press(column < 1 ? RIGHT : LEFT);
            for (let step = 0; step < Math.abs(part - row); step++) {
                await press(row < part ? DOWN : UP);
            }
        }
        await press(BUILD);
        await talk.until("That's perfect! I'll get some bees moved in immediately.", 4);
        const moves = jest.spyOn(me(), 'playAnimation');
        await talk.through([]);
        await until(inTheWorld, 6);
        // human_castteleport
        expect(moves.mock.calls.map(([animation]) => animation)).toContain(714);
        moves.mockRestore();
        expect(me().position.equals(FIELD)).toBe(true);
        await time.advance(1);
        expect(me().inventory.amount(gameId('rs:flax'))).toBe(20);
        expect(eventWith(me())).toBeUndefined();
    }, 300_000);

    it('has the bees out when it is wrong, and the player far away with all they had', async () => {
        await toTheHive();
        // He is there to be asked again when they shut the window
        me().interfaceState.closeAllSlots();
        await time.advance(1);
        const keeper = (await player.look(5)).entities.find(({ name }) => name === 'Bee keeper')!;
        await player.click(keeper.ref, 'Talk-To');
        await talk.until('Ready to try again?', 6);
        await talk.through(['Yeah, let me get on with it.']);
        await until(() => me().interfaceState.widgetOpen('screen', HIVE), 5);
        const forced = jest.spyOn(me(), 'forceChat');
        await press(BUILD);
        await until(inTheWorld, 16);
        expect(forced).toHaveBeenCalledWith('Aaaaargh - BEES!');
        forced.mockRestore();
        expect(LANDINGS.some(({ at }) => at.equals(me().position))).toBe(true);
        expect(me().inventory.items.filter(Boolean)).toEqual([{ itemId: gameId('rs:coins'), amount: 250 }]);
        expect(eventWith(me())).toBeUndefined();
    }, 300_000);
});
