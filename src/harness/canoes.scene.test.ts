import type { Player } from '@engine/world/actor/player/player';
import * as odds from '@engine/world/skill-util/stat-random';
import {
    CANOE_STATIONS,
    CANOE_TYPES,
    CAVE,
    DESTINATION_WIDGET,
    RIVER,
    SHAPE_WIDGET,
    WILDERNESS_POND,
} from '@plugins/skills/woodcutting/canoes/canoes.constants';
import { AXE_ITEM } from '@plugins/skills/woodcutting/woodcutting.constants';
import type { Observation } from './clock';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Canoes through the client, at the real Lumbridge station, held to OSRS's recorded trips tick by tick (cap1723, Lumbridge
 * to Edgeville, and cap4005).
 */
const LUMBRIDGE = CANOE_STATIONS[0];
const EDGEVILLE = CANOE_STATIONS[3];
const FELL_AT = { x: LUMBRIDGE.at.x + 2, y: LUMBRIDGE.at.y };
const BOARD_AT = { x: LUMBRIDGE.at.x + 2, y: LUMBRIDGE.at.y + 2 };
const canoe = (name: string) => CANOE_TYPES.find(type => type.name === name)!;
const widgetRef = (widgetId: number, child: number): string => `widget:${(widgetId << 16) | child}`;

class Trip {
    public scene!: Scene;
    /** The station the player is at. */
    public here = LUMBRIDGE;
    public player!: PlayerChannel;
    public time!: Lockstep;

    public static async at(from: { x: number; y: number }, level: number, axe = AXE_ITEM.steel): Promise<Trip> {
        const trip = new Trip();
        trip.scene = await Scene.create({ seed: 1337 });
        trip.scene.placePlayer({ at: from, skills: { woodcutting: level }, inventory: [axe] });
        Object.assign(trip, await trip.scene.begin());
        await trip.time.advance(2);
        return trip;
    }

    public get self(): Player {
        return this.scene.world.findPlayer(this.scene.username)!;
    }

    /** The station, named by the stage the client draws, so found by where it stands. */
    public async station() {
        const { entities } = await this.player.look();
        return entities.find(({ type, at }) => type === 'object' && at.x === this.here.at.x && at.y === this.here.at.y)!;
    }

    public async click(option: string): Promise<void> {
        await clickInView(this.player, this.time, (await this.station()).ref, option);
    }

    /** What the client got, by tick: animations, sounds, lines, moves, Woodcutting XP. */
    public async watch(ticks: number): Promise<[number, string, unknown][]> {
        const seen: [number, string, unknown][] = [];
        for (let tick = 0; tick < ticks; tick++) {
            const { observations } = await this.time.advance(1);
            const now: [number, string, unknown][] = [];
            for (const o of observations as Observation[]) {
                const what: Record<string, unknown> = {
                    'self.animation': o.id,
                    'message.PlaySound': [o.soundId, o.volume],
                    'message.ReceiveChatboxMessage': o.message,
                    'self.moved': o.to && [(o.to as { x: number }).x, (o.to as { y: number }).y],
                };
                if (o.type in what && !String(o.message ?? '').includes('music track')) {
                    now.push([tick, o.type.replace(/^message\./, ''), what[o.type]]);
                }
            }
            // Within a tick: moves, animations, lines, sounds
            const order = ['self.moved', 'self.animation', 'ReceiveChatboxMessage', 'PlaySound'];
            seen.push(...now.sort(([, a], [, b]) => order.indexOf(a) - order.indexOf(b)));
        }
        return seen;
    }

    /** A click in the middle of a canoe's picture on the shaping interface, where the client offers to make it. */
    public async shape(name: string): Promise<void> {
        const { x, y, width, height } = (await this.widget(SHAPE_WIDGET, canoe(name).litLayer))!;
        await this.player.menuPick(x + width / 2, y + height / 2, `Make ${name} canoe`);
    }

    public async widget(widgetId: number, child: number): Promise<WidgetView | undefined> {
        return Object.values((await this.player.interfaces()).widgets)
            .flat()
            .find(widget => widget?.ref === widgetRef(widgetId, child));
    }

    /** From a standing tree to the map of the river. */
    public async toTheMap(name: string): Promise<void> {
        await this.click('Chop-down');
        await this.time.advance(8);
        await this.click('Shape-Canoe');
        await this.time.advance(4);
        await this.shape(name);
        await this.time.advance(8);
        await this.click(name === 'log' ? 'Float Log' : 'Float Canoe');
        await this.time.advance(4);
        await this.click('Paddle Canoe');
        await this.time.advance(3);
    }
}

const since = (seen: [number, string, unknown][], kind: string) => {
    const start = seen.find(([, what]) => what === kind)![0];
    return seen.map(([tick, what, value]) => [tick - start, what, value]);
};

describe('a waka from Lumbridge to Edgeville, as recorded', () => {
    let trip: Trip;
    let rolls: jest.SpyInstance;

    beforeAll(async () => {
        trip = await Trip.at(FELL_AT, 57);
        // Two carvings fail, as the recorded player's did with steel at 57
        rolls = jest.spyOn(odds, 'statRandom').mockReturnValue(true).mockReturnValueOnce(false).mockReturnValueOnce(false);
    }, 240_000);

    afterAll(async () => {
        rolls.mockRestore();
        await trip.scene.destroy();
    });

    it('fells the station at one swing, without a word', async () => {
        expect((await trip.station()).options).toEqual(['Chop-down']);
        await trip.click('Chop-down');
        expect(since(await trip.watch(8), 'self.animation')).toEqual([
            [0, 'self.animation', 875],
            [0, 'PlaySound', [3037, 1]],
            [1, 'self.animation', -1],
            [1, 'PlaySound', [2734, 1]],
        ]);
        expect((await trip.station()).options).toEqual(['Shape-Canoe']);
    });

    it('walks to the middle of it to shape it, and carves until a roll succeeds', async () => {
        await trip.click('Shape-Canoe');
        await trip.time.advance(4);
        expect((await trip.player.look()).self.position).toEqual(BOARD_AT);
        const before = trip.self.skills.woodcutting.exp;
        await trip.shape('waka');
        const carved = since(await trip.watch(20), 'self.animation');
        // Five strokes, a tick's rest, five more, a rest, and four: done on the sixteenth tick. Heard as each round begins
        expect(carved.filter(([, what]) => what === 'self.animation')).toEqual([
            ...[0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15].map(tick => [tick, 'self.animation', 3289]),
            [16, 'self.animation', -1],
        ]);
        expect(carved.filter(([, what]) => what === 'PlaySound')).toEqual([0, 6, 12].map(tick => [tick, 'PlaySound', [2729, 1]]));
        expect(trip.self.skills.woodcutting.exp - before).toBeCloseTo(150);
        expect((await trip.station()).options).toEqual(['Float Canoe']);
    });

    it('rolls it into the water', async () => {
        await trip.click('Float Canoe');
        const pushed = since(await trip.watch(4), 'self.animation');
        expect(pushed.slice(0, 2)).toEqual([
            [0, 'self.animation', 3301],
            [0, 'PlaySound', [2731, 1]],
        ]);
        expect((await trip.station()).options).toEqual(['Paddle Canoe']);
    });

    it('shows on the map where the player is, and warns of the Wilderness', async () => {
        await trip.click('Paddle Canoe');
        await trip.time.advance(2);
        expect((await trip.widget(DESTINATION_WIDGET, LUMBRIDGE.youAreHere))?.visible).toBe(true);
        expect((await trip.widget(DESTINATION_WIDGET, LUMBRIDGE.layer))?.visible).toBe(false);
        expect((await trip.widget(DESTINATION_WIDGET, EDGEVILLE.youAreHere))?.visible).toBe(false);
        const pond = await trip.widget(DESTINATION_WIDGET, WILDERNESS_POND.travelButtons[0]);
        expect([pond?.visible, pond?.option]).toEqual([true, 'DANGER: Travel to the Wilderness. There are no canoe trees up there!']);
    });

    it('paddles past the banks for 26 ticks, lands at Edgeville and sinks', async () => {
        const camera = jest.spyOn(trip.self.outgoingPackets, 'snapCameraTo');
        const tabs = jest.spyOn(trip.self, 'setSidebarWidget');
        const button = (await trip.widget(DESTINATION_WIDGET, EDGEVILLE.travelButtons[0]))!;
        expect(button.option).toBe('Travel to Edgeville.');
        await trip.player.click(button.ref);
        const seen: [number, string, unknown][] = [];
        const banks: string[][] = [];
        for (let tick = 0; tick < 36; tick++) {
            seen.push(...(await trip.watch(1)).map(([, what, value]): [number, string, unknown] => [tick, what, value]));
            const { entities } = await trip.player.look(20);
            banks.push(
                entities
                    .filter(({ type }) => type === 'npc')
                    .map(({ id, at }) => `${id} ${at.x},${at.y}`)
                    .sort(),
            );
        }
        const start = seen.find(([, what]) => what === 'self.moved')![0];
        expect(seen.map(([tick, what, value]) => [tick - start, what, value])).toEqual([
            [0, 'self.moved', [RIVER.seat.x, RIVER.seat.y]],
            [1, 'self.animation', 3302],
            [1, 'PlaySound', [2728, 16]],
            [26, 'self.moved', [EDGEVILLE.lands.x, EDGEVILLE.lands.y]],
            [26, 'self.animation', -1],
            [27, 'ReceiveChatboxMessage', 'You arrive at Edgeville.'],
            [27, 'ReceiveChatboxMessage', 'Your canoe sinks into the water after the hard journey.'],
            [27, 'PlaySound', [2732, 1]],
        ]);
        // The banks at four moments of the recorded ride
        expect(banks[start + 1]).toEqual(['3332 1822,4516', '3333 1821,4503', '3335 1820,4516', '3336 1819,4516']);
        expect(banks[start + 7]).toEqual(['3332 1822,4522', '3333 1821,4509', '3335 1820,4522', '3336 1819,4522']);
        expect(banks[start + 11]).toEqual(['3332 1821,4503', '3333 1821,4513', '3335 1820,4501', '3336 1819,4505']);
        expect(banks[start + 25]).toEqual(['3332 1821,4517', '3333 1821,4523', '3335 1820,4515', '3336 1819,4519']);
        expect(camera.mock.calls[0].slice(1)).toEqual([255, 0, 100]);
        expect(camera.mock.calls[0][0]).toMatchObject({ x: RIVER.seat.x - 5, y: RIVER.seat.y });
        // The tabs come back as they were
        expect(new Set(tabs.mock.calls.map(([tab]) => tab)).size).toBe(tabs.mock.calls.length / 2);
        expect(trip.self.arena).toBeNull();
        expect(trip.self.lock.mayStandOn(trip.self.position)).toBe(true);
        await trip.player.walkTo(EDGEVILLE.lands.x + 2, EDGEVILLE.lands.y);
        await trip.time.advance(4);
        expect(trip.self.position.x).toBe(EDGEVILLE.lands.x + 2);
        camera.mockRestore();
        tabs.mockRestore();
    });
});

describe('canoes that cannot, and players who cannot', () => {
    let trip: Trip | undefined;

    afterEach(async () => {
        await trip?.scene.destroy();
        trip = undefined;
    });

    it('offers a log only the next station', async () => {
        trip = await Trip.at(FELL_AT, 99, AXE_ITEM.rune);
        await trip.toTheMap('log');
        const shown = await Promise.all(CANOE_STATIONS.map(async ({ layer }) => (await trip!.widget(DESTINATION_WIDGET, layer))?.visible));
        expect(shown).toEqual([false, true, false, false]);
        expect((await trip.widget(DESTINATION_WIDGET, WILDERNESS_POND.layer))?.visible).toBe(false);
        // Nor by asking anyway: no client can, with the option hidden, so the request is made by hand
        void trip.self.actionPipeline.call('button', trip.self, DESTINATION_WIDGET, EDGEVILLE.travelButtons[0]);
        await trip.time.advance(4);
        expect((await trip.player.look()).self.position).toEqual(BOARD_AT);
    }, 240_000);

    it("goes to the Champions' Guild in a dugout, and home from there in a stable one", async () => {
        const guild = CANOE_STATIONS[1];
        trip = await Trip.at(FELL_AT, 99, AXE_ITEM.rune);
        for (const [name, paid, from, to] of [
            ['dugout', 60, LUMBRIDGE, guild],
            ['stable dugout', 90, guild, LUMBRIDGE],
        ] as const) {
            trip.here = from;
            const before = trip.self.skills.woodcutting.exp;
            await trip.toTheMap(name);
            expect(trip.self.skills.woodcutting.exp - before).toBeCloseTo(paid);
            const [button] = to.travelButtons;
            await trip.player.click(widgetRef(DESTINATION_WIDGET, button));
            const heard = (await trip.watch(36)).filter(([, what]) => what === 'ReceiveChatboxMessage').map(([, , line]) => line);
            expect(heard).toContain(`You arrive at ${to.arrivalName}.`);
            expect((await trip.player.look()).self.position).toMatchObject(to.lands);
        }
    }, 240_000);

    it('takes a waka into the Wilderness, where the player walks back', async () => {
        trip = await Trip.at(FELL_AT, 99, AXE_ITEM.rune);
        await trip.toTheMap('waka');
        await trip.player.click(widgetRef(DESTINATION_WIDGET, WILDERNESS_POND.travelButtons[0]));
        const seen = await trip.watch(24);
        const moved = seen.filter(([, what]) => what === 'self.moved');
        expect(moved.map(([, , to]) => to)).toEqual([
            [CAVE.seat.x, CAVE.seat.y],
            [WILDERNESS_POND.lands.x, WILDERNESS_POND.lands.y],
        ]);
        // Shorter than the river's 26
        expect(moved[1][0] - moved[0][0]).toBe(14);
        expect(seen.filter(([, what]) => what === 'ReceiveChatboxMessage').map(([, , line]) => line)).toEqual([
            'You arrive in the wilderness. There are no trees suitable to make a canoe.',
            "Your canoe sinks into the water after the hard journey. Looks like you're walking back.",
        ]);
    }, 240_000);

    it('sinks off the bank at the Barbarian Village, east to west', async () => {
        trip = await Trip.at(FELL_AT, 99, AXE_ITEM.rune);
        await trip.toTheMap('waka');
        const village = CANOE_STATIONS[2];
        const sinking = jest.spyOn(trip.self.instance, 'spawnTemporaryGameObject');
        await trip.player.click(widgetRef(DESTINATION_WIDGET, village.travelButtons[0]));
        const seen = await trip.watch(36);
        expect(seen.filter(([, what]) => what === 'ReceiveChatboxMessage').map(([, , line]) => line)).toContain(
            'You arrive at the Barbarian Village.',
        );
        expect(sinking.mock.calls.map(([{ objectId, x, y, orientation }]) => [objectId, x, y, orientation])).toEqual([
            [12162, 3106, 3415, 0],
        ]);
        sinking.mockRestore();
    }, 240_000);

    it('lights only the log at level 12, and fells nothing at 11', async () => {
        trip = await Trip.at(FELL_AT, 11);
        await trip.click('Chop-down');
        const refused = await trip.watch(6);
        expect(refused.map(([, , line]) => line)).toEqual(['You need a Woodcutting level of 12 to make a canoe.']);
        trainedTo(trip.self, 'woodcutting', 12);
        await trip.click('Chop-down');
        await trip.time.advance(8);
        await trip.click('Shape-Canoe');
        await trip.time.advance(4);
        for (const { name, litLayer, dimLayer } of CANOE_TYPES) {
            expect([name, (await trip.widget(SHAPE_WIDGET, litLayer))?.visible ?? false]).toEqual([name, name === 'log']);
            expect(dimLayer === null || (await trip.widget(SHAPE_WIDGET, dimLayer))?.visible).toBe(true);
        }
    }, 240_000);
});
