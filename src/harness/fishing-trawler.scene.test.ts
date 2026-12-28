import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { FULL_RUN_ENERGY } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setCatch } from '@plugins/minigames/fishing-trawler/log-book';
import { Trip } from '@plugins/minigames/fishing-trawler/trip';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The Fishing Trawler through the client, alone: over the plank, the minute, the leaks, the bucket and the net, home with a catch; and once to the bottom. */
describe('a trip on the Fishing Trawler', () => {
    const Id = { plank: 2178, planksBack: 2179, leak: 2167, net: 2164, ripped: 2172, up: 2174, down: 2175, barrel: 2160, catch: 2166 };
    const JOURNEY = 299;
    const STATUS = 366;
    const HOW_TO = 368;
    const CATCH = 367;
    const ASHORE = { x: 3026, y: 3156 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let dice: jest.SpyInstance;
    const said: string[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const trip = (): Trip => Trip.underWay!;

    const listen = (observations: Observation[]): void =>
        void said.push(...observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message)));
    const until = async (what: string, is: () => boolean | Promise<boolean>, ticks = 40): Promise<number> => {
        for (let tick = 0; tick <= ticks; tick++) {
            if (await is()) {
                return tick;
            }
            listen((await time.advance(1)).observations);
        }
        throw new Error(`Not in ${ticks} ticks: ${what}. Last said: ${said.slice(-3).join(' | ')}`);
    };
    const hears = (line: string, ticks?: number): Promise<number> => until(line, () => said.includes(line), ticks);
    const see = async (id: number) => (await player.look(14)).entities.filter(each => each.type === 'object' && each.id === id);
    const nearest = async (id: number, option: string): Promise<void> => {
        // The client draws what the server has a tick later
        await until(`${id} in sight`, async () => (await see(id)).length > 0, 5);
        const { x, y } = self().position;
        const [first] = (await see(id)).sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        said.length = 0;
        await clickInView(player, time, first.ref, option);
    };
    const bucket = async (key: string, option: string): Promise<void> => {
        said.length = 0;
        await player.openTab(3);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, option);
    };
    const screen = async () => (await player.look(0)).interfaces;
    const fromTheNet = async (option: string): Promise<void> => {
        const places = Object.values((await player.interfaces()).widgets)
            .flat()
            .find(widget => widget?.id === (CATCH << 16) + 75)!;
        await player.menuPick(places.x + 16, places.y + 16, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2978 });
        scene.placePlayer({
            at: { x: 2676, y: 3170 },
            skills: { fishing: 99, crafting: 99, hitpoints: 30 },
            inventory: [
                { itemId: gameId('rs:swamp_paste'), amount: 50 },
                gameId('rs:rope'),
                gameId('rs:rope'),
                gameId('rs:bailing_bucket'),
            ],
        });
        await scene.spawnNpc('rs:murphy', { x: 2668, y: 3162 }, 'SOUTH', { respawn: false });
        await scene.spawnNpc('rs:murphy:464', { x: 1885, y: 4825 }, 'SOUTH', { respawn: false });
        await scene.spawnNpc('rs:murphy:466', { x: 1947, y: 4827 }, 'SOUTH', { respawn: false });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    beforeEach(() => {
        // Nothing comes of any chance but where a test asks for it
        dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.9999);
    });
    afterEach(() => {
        dice.mockRestore();
    });
    afterAll(async () => {
        await scene.destroy();
    });

    /** Before the nearer of the two planks: the other is behind it. */
    const toThePlank = async (): Promise<void> => {
        self().teleport(new Position(2676, 3170, 0));
        await time.advance(3);
    };
    const talkToMurphy = async (...choices: string[]): Promise<string> => {
        const murphy = (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && name === 'Murphy')!;
        await clickInView(player, time, murphy.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    it('is told of by Murphy on the pier, who says what one needs for it', async () => {
        const told = await talkToMurphy('Could I help?', "I'll be fine, let's go.");
        expect(told).toContain('Well hello my brave adventurer.');
        expect(told).toContain('You need a fishing level of 15 or above to catch any fish on the trawler.');
        expect(told).toContain('Aye aye! Meet me on board the trawler. I just need to get a few things together.');
    });

    it('is boarded over the plank, and left over it again, while the minute runs', async () => {
        await toThePlank();
        await bucket('rs:bailing_bucket', 'Bail-with');
        await hears("You don't really need to bail yet.");
        await nearest(Id.plank, 'Cross');
        await until('the deck', () => self().position.level === 1);
        expect(self().position.x).toBeLessThanOrEqual(2673);
        await nearest(Id.planksBack, 'Cross');
        await until('the pier', () => self().position.level === 0 && self().position.x > 2673);
    });

    it('sails a minute after somebody is aboard: the journey, how to play, and the boat at sea', async () => {
        await time.advance(3);
        await nearest(Id.plank, 'Cross');
        await until('the deck', () => self().position.level === 1);
        const waited = await until('the boat to sail', () => Trip.underWay !== null, 110);
        expect(waited).toBeGreaterThan(95);
        await until('the journey', async () => (await screen()).screen === JOURNEY, 2);
        await until('the end of the journey', async () => (await screen()).screen === HOW_TO, 25);
        expect(self().savedPosition).toMatchObject(ASHORE);
        expect(self().interfaceState.screenOverlayWidget).toBe(STATUS);
        const { widgets } = await player.interfaces();
        expect(
            Object.values(widgets)
                .flat()
                .filter(({ visible, text }) => visible && text)
                .map(({ text }) => text),
        ).toEqual(expect.arrayContaining(['Okay', 'Nothing', '10 mins']));
        // Its own cross
        await player.click(`widget:${(HOW_TO << 16) | 9}`);
        await until('the lines shut', async () => (await screen()).screen === null);
    }, 240_000);

    it('has a leak that lets water in, and is filled with paste', async () => {
        dice.mockReturnValue(0);
        await until('the leaks', () => trip().condition.water > 0, 60);
        dice.mockReturnValue(0.9999);
        const leaks = await see(Id.leak);
        expect(leaks).toHaveLength(4);
        await nearest(Id.leak, 'Fill');
        await until('a leak less', async () => (await see(Id.leak)).length === 3);
        expect(held('rs:swamp_paste')).toBe(49);
        for (let left = 3; left > 0; left--) {
            await nearest(Id.leak, 'Fill');
            await until('a leak less', async () => (await see(Id.leak)).length === left - 1);
        }
        const { water } = trip().condition;
        await time.advance(10);
        expect(trip().condition.water).toBe(water);
        expect(held('rs:swamp_paste')).toBe(46);
    }, 240_000);

    it('has its net looked at up the ladder, and mended with rope when it is ripped', async () => {
        await nearest(Id.up, 'Climb-up');
        await until('the deck', () => self().position.level === 1);
        if (!trip().netIsRipped) {
            await nearest(Id.net, 'Inspect');
            await hears('The net is not damaged.');
            dice.mockReturnValue(0);
            await hears('The net has ripped!', 12);
            dice.mockReturnValue(0.9999);
        }
        await nearest(Id.ripped, 'Inspect');
        // At level 99 it holds always
        await hears('You manage to fix the net.');
        expect([held('rs:rope'), trip().netIsRipped]).toEqual([1, false]);
        expect((await see(Id.net)).length).toBe(1);
        await nearest(Id.down, 'Climb-down');
        await until('the hold', () => self().position.level === 0);
    }, 240_000);

    it('is the flooded boat once it has thirty of water in it, and the dry one again when all is bailed out', async () => {
        dice.mockReturnValue(0);
        await until('the flood', () => self().position.x > 1984, 80);
        dice.mockReturnValue(0.9999);
        expect(self().position.level).toBe(0);
        await time.advance(2);
        while ((await see(Id.leak)).length > 0) {
            const { length } = await see(Id.leak);
            await nearest(Id.leak, 'Fill');
            await until('a leak less', async () => (await see(Id.leak)).length < length);
        }
        const { water } = trip().condition;
        await bucket('rs:bailing_bucket', 'Bail-with');
        await hears('You fill your bucket with water.');
        await until('the bucket', () => held('rs:bailing_bucket:585') === 1);
        expect(trip().condition.water).toBe(water - 1);
        await bucket('rs:bailing_bucket:585', 'Empty');
        await hears('You tip the water over the side.');
        await until('the empty bucket', () => held('rs:bailing_bucket') === 1);
        // The rest of it, which is the same over again
        while (trip().condition.water > 0) {
            trip().bail();
        }
        await until('the dry boat', () => self().position.x < 1984, 10);
    }, 240_000);

    it('comes home after ten minutes, with a share of the catch in the net on the pier', async () => {
        // Ripped once more in the flood, and nothing is caught in it so
        expect(trip().netIsRipped).toBe(true);
        dice.mockReturnValue(0.09);
        const { fish: before } = trip().condition;
        await time.advance(10);
        expect(trip().condition.fish).toBe(before);
        dice.mockReturnValue(0.9999);
        await nearest(Id.up, 'Climb-up');
        await until('the deck', () => self().position.level === 1);
        await nearest(Id.ripped, 'Inspect');
        await hears('You manage to fix the net.');
        dice.mockReturnValue(0.09);
        await until('some fish', () => trip().condition.fish >= 5 || trip().condition.water > 20, 60);
        dice.mockReturnValue(0.9999);
        await hears('Murphy turns the boat towards shore.', 1000);
        const { fish } = trip().condition;
        await until('the pier', () => Trip.underWay === null, 30);
        expect(Math.max(Math.abs(self().position.x - 2668), Math.abs(self().position.y - 3162))).toBeLessThanOrEqual(4);
        expect(self().interfaceState.screenOverlayWidget).toBeNull();
        expect(fish).toBeGreaterThan(0);

        await time.advance(2);
        dice.mockReturnValue(0);
        const { exp } = self().skills.fishing;
        await nearest(Id.catch, 'Inspect');
        await until('the catch', async () => (await screen()).screen === CATCH);
        expect(self().skills.fishing.exp - exp).toBe(46 * fish);
        expect(fish).toBeGreaterThan(2);
        await fromTheNet('Withdraw 1');
        await until('a manta ray', () => held('rs:raw_manta_ray') === 1);
        // As many as the pack holds; what is left in the net is gone with the window
        self().inventory.items.forEach(
            (item, slot) => item || slot % 2 || self().inventory.set(slot, { itemId: gameId('rs:pot'), amount: 1 }),
        );
        const room = self().inventory.getOpenSlotCount();
        await fromTheNet('Withdraw All');
        await until('the rest of them, or a full pack', () => held('rs:raw_manta_ray') === 1 + Math.min(room, fish - 1));
        if ((await screen()).screen === CATCH) {
            await player.click(`widget:${(CATCH << 16) | 77}`);
        }
        await until('the window shut', async () => (await screen()).screen === null);
        await nearest(Id.catch, 'Inspect');
        expect(await talkThrough(player, time)).toContain("I'd better not steal other people's fish!");
    }, 600_000);

    it('has what is left of the catch in the net again for one who was gone from the world in front of it', async () => {
        self().inventory.clear();
        setCatch(self(), 4);
        dice.mockReturnValue(0);
        await nearest(Id.catch, 'Inspect');
        await until('the catch', async () => (await screen()).screen === CATCH);
        await fromTheNet('Withdraw 1');
        await until('a manta ray', () => held('rs:raw_manta_ray') === 1);
        const { exp } = self().skills.fishing;
        await scene.relog(time);
        await nearest(Id.catch, 'Inspect');
        await until('the rest of the catch', async () => (await screen()).screen === CATCH);
        await fromTheNet('Withdraw All');
        await until('all four', () => held('rs:raw_manta_ray') === 4);
        await until('the window shut', async () => (await screen()).screen === null);
        // Drawn once, and learnt from once
        expect(self().skills.fishing.exp).toBe(exp);
        await nearest(Id.catch, 'Inspect');
        expect(await talkThrough(player, time)).toContain("I'd better not steal other people's fish!");
    }, 300_000);

    it('goes down when it is full, and a barrel brings one ashore', async () => {
        // He knows them now
        expect(await talkToMurphy('We keep sinking! Can you give me some advice?')).toContain('If all else fails use a bailing bucket!');
        const out = jest.spyOn(Trip, 'underWay', 'get').mockReturnValue({} as Trip);
        expect(await talkToMurphy("Yes, let's do it!")).toContain("I'm already on a fishing trip with someone.");
        out.mockRestore();
        const again = await talkToMurphy("Yes, let's do it!");
        expect(again).toContain('Hello again Murphy.');
        expect(again).toContain('Aye aye! Meet me on board the trawler.');
        await toThePlank();
        await nearest(Id.plank, 'Cross');
        await until('the boat to sail', () => Trip.underWay !== null, 130);
        await until('the end of the journey', async () => (await screen()).screen === HOW_TO, 25);
        await player.click(`widget:${(HOW_TO << 16) | 9}`);
        dice.mockReturnValue(0);
        await until('the wreck', () => self().position.x < 1984 && self().position.x >= 1920, 300);
        dice.mockReturnValue(0.9999);
        expect([Trip.underWay, self().interfaceState.screenOverlayWidget]).toEqual([null, null]);
        // Swimming is a tile a tick, for one who runs everywhere else too
        self().settings.runEnabled = true;
        self().setRunEnergy(FULL_RUN_ENERGY);
        // The client has the water before it by then
        await time.advance(3);
        const { x, y } = self().position;
        await player.walkTo(x - 4, y);
        const swum: number[] = [];
        for (let tick = 0; tick < 8; tick++) {
            const from = self().position.copy();
            await time.advance(1);
            swum.push(Math.max(Math.abs(self().position.x - from.x), Math.abs(self().position.y - from.y)));
        }
        expect(Math.max(...swum)).toBe(1);
        const { hitpoints } = self().skills;
        const before = hitpoints.level;
        // Two of these float inside the hull; of the others some are out of a swimmer's reach
        await nearest(Id.barrel, 'Climb-on');
        expect(await talkThrough(player, time)).toContain('You climb onto the floating barrel');
        await until('the shore', () => self().position.x > 2900, 5);
        expect(self().position).toMatchObject(ASHORE);
        expect((await player.look(1)).chat.map(({ text }) => text)).toContain('You make it to the shore tired and weary.');
        await time.advance(2);
        expect(before - self().skills.hitpoints.level).toBe(2);
        // Ashore they run again
        expect(self().walkingQueue.speed).toBeNull();
        self().settings.runEnabled = false;
    }, 600_000);

    it('puts who logs out at sea or in the water ashore as they come back', async () => {
        dice.mockReturnValue(0.9999);
        const comesBackAshore = async (from: string): Promise<void> => {
            await scene.relog(time);
            await time.advance(2);
            const { x, y, level } = self().position;
            expect([from, x, y, level]).toEqual([from, ASHORE.x, ASHORE.y, 0]);
            expect([self().interfaceState.screenOverlayWidget, self().awayFrom]).toEqual([null, null]);
            expect((await player.map(4)).reachableTiles).toBeGreaterThan(20);
        };
        // Nobody is counted before the clock of a trip runs, so an empty boat is free after the first five ticks of it
        const free = (): Promise<number> => until('the boat to be free', () => Trip.underWay === null, 45);
        const sails = async (): Promise<void> => {
            await free();
            await toThePlank();
            await nearest(Id.plank, 'Cross');
            await until('the boat to sail', () => Trip.underWay !== null, 130);
            await until('the end of the journey', async () => (await screen()).screen === HOW_TO, 25);
            await player.click(`widget:${(HOW_TO << 16) | 9}`);
            await time.advance(2);
        };
        await sails();
        await comesBackAshore('the boat at sea');
        await sails();
        trip().goesUnder(self());
        await time.advance(3);
        expect(self().position.x).toBeLessThan(1984);
        await comesBackAshore('the water by the wreck');
        // Its world ends with this scene, and the trip has to be over before
        await free();
    }, 600_000);
});

/** Murphy sinks the boat for one who insists, and for nobody else on it. */
describe('two on the Fishing Trawler, one of whom has had enough', () => {
    const PIER = { x: 2676, y: 3170 };
    const PLANK = 2178;

    let scene: Scene;
    let time: Lockstep;
    let first: PlayerChannel;
    let second: PlayerChannel;
    const one = () => scene.world.findPlayer(scene.username)!;
    const other = () => scene.world.findPlayer(scene.secondUsername)!;
    const until = async (what: string, is: () => boolean, ticks: number): Promise<void> => {
        for (let tick = 0; !is(); tick++) {
            expect(`${what}, ${tick < ticks ? 'in time' : 'too late'}`).toBe(`${what}, in time`);
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2979 });
        scene.placePlayer({ at: PIER });
        scene.placeSecondPlayer({ at: { x: PIER.x, y: PIER.y - 1 } });
        await scene.spawnNpc('rs:murphy:464', { x: 1888, y: 4825 }, 'SOUTH', { respawn: false });
        const begun = await scene.begin();
        ({ time, player: first } = begun);
        second = begun.second!;
        await time.advance(2);
        jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.9999);
    }, 240_000);
    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    it('has him go down alone, and the boat sail on with the other', async () => {
        for (const [channel, who] of [
            [first, one],
            [second, other],
        ] as const) {
            const plank = (await channel.look(8)).entities.find(
                ({ type, id, at }) => type === 'object' && id === PLANK && at.x === PIER.x - 1,
            )!;
            await clickInView(channel, time, plank.ref, 'Cross');
            await until('the deck', () => who().position.level === 1, 10);
        }
        await until('the boat to sail', () => Trip.underWay !== null, 110);
        const trip = Trip.underWay!;
        expect(trip.players).toHaveLength(2);
        await time.advance(26);
        // The lines of how to play lie over the boat
        await first.click(`widget:${(368 << 16) | 9}`);
        await time.advance(2);
        const murphy = (await first.look(12)).entities.find(({ type, name }) => type === 'npc' && name === 'Murphy')!;
        await clickInView(first, time, murphy.ref, 'Talk-to');
        const said = await talkThrough(first, time, ["I've had enough, take me back.", 'I insist Murphy, take me back.']);
        expect(said).toContain('Murphy attempts to sharply turn the large ship.');
        await until('the wreck', () => one().position.x >= 1920 && one().position.x < 1984, 5);
        expect(trip.players).toEqual([other()]);
        expect([Trip.underWay, other().position.x < 1920]).toEqual([trip, true]);
        await time.advance(30);
        expect(Trip.underWay).toBe(trip);
    }, 240_000);
});
