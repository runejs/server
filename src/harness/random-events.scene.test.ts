import { gameId, widgets } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { attackRefused } from '@plugins/combat/core/attack-rules';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { isTrading, offer, requestTrade } from '@plugins/player/trade/trade';
import { bringEvent, eventOver, eventWith, makeEventDue, setNoEventsRule } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import { serverConfig } from '@server/game/game-server';
import type { Observation } from './clock';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';
import { leaveRoom } from './util/leave-room';

/**
 * The random events that come to anyone (plans/server/review/random-events.md, part 1): the genie, the old man, the drunken dwarf
 * and the swarm. What each gives, what each does to one who will not listen, and that nobody loses a thing to one of them.
 */
const FIELD = new Position(3222, 3218, 0);
const BESIDE = new Position(3223, 3219, 0);
const LAMP = 'rs:lamp';
const SMOKE = 86;
const SMOKE_GOES = 1931;
const STONE = 33;
const WHISTLE = 2297;
const RANGE = 2728;
const VISITORS = ['rs:genie', 'rs:mysterious_old_man', 'rs:drunken_dwarf', 'rs:swarm'];

describe('a random event', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const other = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    const visitor = (key: string): Npc | undefined => scene.world.npcList.find(npc => npc?.exists && npc.key === key) ?? undefined;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const pack = (): string => JSON.stringify(me().inventory.items);
    const lines = (seen: Observation[]): [number, string][] =>
        seen.filter(o => o.type === 'npc.chat').map(o => [Number(o.tick), String(o.text)]);
    const hasLanded = (): boolean => LANDINGS.some(({ at }) => at.equals(me().position));
    const apart = (npc: Npc): number => Math.max(Math.abs(npc.position.x - me().position.x), Math.abs(npc.position.y - me().position.y));

    const talk = async (channel: PlayerChannel, name: string): Promise<void> => {
        const found = PlayerChannel.find(await channel.look(12), name, 'Talk-to');
        expect(found).not.toBeNull();
        await channel.click(found!.ref, 'Talk-to');
    };

    /** Whichever of them all has come is gone again, and the player back from wherever it took them. */
    const isLetBe = async (): Promise<void> => {
        const isNear = ({ position }: Npc): boolean => position.distanceBetween(FIELD) < 20;
        await time.advance(12);
        await leaveRoom(me(), time);
        scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.scripted && isNear(npc)).forEach(npc => npc.despawn());
        eventOver(me());
        me().interfaceState.closeAllSlots();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 99);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2212 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 99, defence: 1, cooking: 99 } });
        scene.placeSecondPlayer({ at: BESIDE });
        scene.spawnObject({ id: RANGE, at: { x: FIELD.x, y: FIELD.y + 1 }, type: 10 });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
    }, 300_000);

    beforeEach(async () => {
        // Whoever an earlier test left behind is not this one's
        scene.world.npcList.filter(npc => npc?.exists && VISITORS.includes(npc.key)).forEach(npc => npc.despawn());
        eventOver(me());
        await time.advance(10);
        me().interfaceState.closeAllSlots();
        me().teleport(FIELD.copy());
        me().inventory.clear();
        setHitpoints(me(), 99);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a genie, with a lamp for his master and an excuse for everyone else', async () => {
        expect(bringEvent(me(), 'genie')).toBe(true);
        // One at a time
        expect(bringEvent(me(), 'swarm')).toBe(false);
        const { observations } = await time.advance(3);
        expect(lines(observations).map(([, text]) => text)).toEqual(['Greetings master Harness!']);
        expect(observations.some(o => o.type === 'message.CreateStationaryGFX' && o.id === SMOKE)).toBe(true);
        expect(apart(visitor('rs:genie')!)).toBe(1);

        await talk(second, 'Genie');
        const excuse = await new Conversation(second, time).until("Sorry, but I'm trying to talk to Harness.");
        expect(excuse.join(' ')).toContain('However, he appears to be ignoring me...');
        expect(other().inventory.amount(gameId(LAMP))).toBe(0);

        await talk(player, 'Genie');
        await new Conversation(player, time).until("Ah, so you are there master. I'm so glad you");
        expect(held(LAMP)).toBe(1);
        const left = (await time.advance(8)).observations;
        expect(visitor('rs:genie')).toBeUndefined();
        expect(left.some(o => o.type === 'message.PlaySound' && o.soundId === SMOKE_GOES)).toBe(true);
        other().interfaceState.closeAllSlots();
    });

    it('leaves the lamp on the ground for one with a full pack', async () => {
        fillPack(me());
        bringEvent(me(), 'genie');
        await time.advance(3);
        await talk(player, 'Genie');
        await time.advance(4);
        expect(held(LAMP)).toBe(0);
        expect(atFeet(me(), LAMP)).toBe(1);
        await time.advance(8);
    });

    it('is a genie who throws away one who ignores him, with everything they carry', async () => {
        fillPack(me(), { 'rs:coins': 1000 });
        const before = pack();
        bringEvent(me(), 'genie');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 90 && !hasLanded(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        const said = lines(seen);
        expect(said.map(([, text]) => text)).toEqual([
            'Greetings master Harness!',
            'Ehem... master Harness?',
            'Are you there, master Harness?',
            "You shouldn't ignore a Genie master Harness?",
            'No one ignores me!',
        ]);
        expect(said.slice(1).map(([tick], index) => tick - said[index][0])).toEqual([20, 20, 20, 20]);
        expect(hasLanded()).toBe(true);
        expect(pack()).toBe(before);
        expect(visitor('rs:genie')).toBeUndefined();
        await time.advance(3);
        expect(hasLanded()).toBe(true);
    }, 120_000);

    it('waits for a trade to end before it throws anyone, and the trade is whole', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 500 });
        bringEvent(me(), 'old man');
        await time.advance(70);
        requestTrade(me(), other());
        requestTrade(other(), me());
        offer(me(), 0, gameId('rs:coins'), 500);
        await time.advance(20);
        expect(visitor('rs:mysterious_old_man')).toBeUndefined();
        expect(isTrading(me())).toBe(true);
        expect(me().position.equals(FIELD)).toBe(true);
        me().interfaceState.closeAllSlots();
        await time.advance(5);
        expect(isTrading(me())).toBe(false);
        expect(hasLanded()).toBe(true);
        expect(held('rs:coins')).toBe(500);
        expect(other().inventory.amount(gameId('rs:coins'))).toBe(0);
    }, 120_000);

    it("leaves the bank's PIN pad be", async () => {
        bringEvent(me(), 'genie');
        await time.advance(75);
        const keypad = widgets.bank.pinKeypadWidget.widgetId;
        me().interfaceState.openWidget(keypad, { slot: 'screen' });
        await time.advance(15);
        expect(me().interfaceState.widgetOpen('screen', keypad)).toBe(true);
        expect(me().position.equals(FIELD)).toBe(true);
        me().interfaceState.closeAllSlots();
        await time.advance(5);
        expect(hasLanded()).toBe(true);
    }, 120_000);

    it('is an old man with a present, who keeps up with a player who goes far', async () => {
        bringEvent(me(), 'old man');
        await time.advance(3);
        // Varrock's square
        me().teleport(new Position(3213, 3424, 0));
        const { observations } = await time.advance(20);
        expect(lines(observations).map(([, text]) => text)).toContain('ehem... Hello Harness!');
        expect(apart(visitor('rs:mysterious_old_man')!)).toBeLessThanOrEqual(2);
        await talk(player, 'Mysterious Old Man');
        await new Conversation(player, time).until('Ah, so you are there.');
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
        await time.advance(8);
        expect(visitor('rs:mysterious_old_man')).toBeUndefined();
    });

    it('does not follow into an arena, and throws nobody out of one', async () => {
        bringEvent(me(), 'genie');
        await time.advance(3);
        const arena = openArena(me(), { around: me().position });
        for (const key of ['genie', 'old man', 'drunken dwarf', 'swarm']) {
            expect(bringEvent(me(), key)).toBe(false);
        }
        await time.advance(100);
        expect(visitor('rs:genie')).toBeUndefined();
        expect(arena.open).toBe(true);
        expect(me().position.equals(FIELD)).toBe(true);
        arena.close();
    }, 120_000);

    it('comes to nobody whom a rule keeps it from, and does not follow them there', async () => {
        let plays = false;
        setNoEventsRule('scene', player => plays && player === me());
        bringEvent(me(), 'old man');
        await time.advance(3);
        plays = true;
        expect(bringEvent(me(), 'genie')).toBe(false);
        await time.advance(60);
        expect(visitor('rs:mysterious_old_man')).toBeUndefined();
        expect(me().position.equals(FIELD)).toBe(true);
        expect(eventWith(me())).toBeUndefined();
        plays = false;
        expect(bringEvent(me(), 'genie')).toBe(true);
    }, 120_000);

    it('comes to nobody held by an encounter, and says nothing over a cutscene', async () => {
        const encounter = me().lock.hold('encounter');
        expect(bringEvent(me(), 'genie')).toBe(false);
        encounter.release();

        bringEvent(me(), 'genie');
        await time.advance(3);
        const cutscene = me().lock.hold('cutscene');
        expect(lines((await time.advance(100)).observations)).toEqual([]);
        expect(me().position.equals(FIELD)).toBe(true);
        cutscene.release();
        expect(lines((await time.advance(3)).observations).map(([, text]) => text)).toEqual(['Ehem... master Harness?']);
        await talk(player, 'Genie');
        await time.advance(10);
        expect(held(LAMP)).toBe(1);
    }, 120_000);

    it('is a dwarf who shares his meal', async () => {
        bringEvent(me(), 'drunken dwarf');
        const { observations } = await time.advance(3);
        expect(lines(observations).map(([, text]) => text)).toEqual(["'Ello der Harness! *hic*"]);
        await talk(player, 'Drunken Dwarf');
        await new Conversation(player, time).until("I 'new it were you matey!");
        expect([held('rs:kebab'), held('rs:beer')]).toEqual([1, 1]);
        await time.advance(3);
        expect(visitor('rs:drunken_dwarf')).toBeUndefined();
    });

    it('is a dwarf who stones one who ignores him, until they get away', async () => {
        bringEvent(me(), 'drunken dwarf');
        const called = (await time.advance(42)).observations;
        const said = lines(called);
        expect(said.map(([, text]) => text)).toEqual([
            "'Ello der Harness! *hic*",
            'Aww comeon, talk to ikle me Harness!',
            'Oi, are you der Harness!',
            'Dunt ignore your mate, Harness!',
            'I hates yoo Harness!',
        ]);
        expect(said.slice(1).map(([tick], index) => tick - said[index][0])).toEqual([10, 10, 10, 10]);
        // He whistles with every one of them
        const whistled = called.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === WHISTLE);
        expect(whistled.map(({ tick }) => tick)).toEqual(said.map(([tick]) => tick));

        const { observations } = await time.advance(50);
        const stones = observations.filter(o => o.type === 'message.CreateProjectile' && o.gfxId === STONE);
        expect(stones.length).toBeGreaterThanOrEqual(9);
        expect(new Set(stones.slice(1).map((stone, index) => stone.tick - stones[index].tick))).toEqual(new Set([4]));
        const hurts = observations.filter(o => o.type === 'self.hit').map(o => Number(o.damage));
        expect(Math.max(...hurts)).toBe(1);

        // He cannot be fought, by hand or by striking back
        const dwarf = visitor('rs:drunken_dwarf')!;
        expect(attackRefused(me(), dwarf, 'other', 'unasked')).toBe(true);
        expect(combatStateOf(me()).target).toBeNull();

        me().teleport(new Position(FIELD.x, FIELD.y - 80, 0));
        await time.advance(20);
        expect(visitor('rs:drunken_dwarf')).toBeUndefined();
    }, 120_000);

    it('is a dwarf who still shares with one who speaks to him at last', async () => {
        bringEvent(me(), 'drunken dwarf');
        await time.advance(60);
        expect(combatStateOf(visitor('rs:drunken_dwarf')!).target).toBe(me());
        await talk(player, 'Drunken Dwarf');
        await time.advance(5);
        expect([held('rs:kebab'), held('rs:beer')]).toEqual([1, 1]);
        expect(visitor('rs:drunken_dwarf')).toBeUndefined();
    }, 120_000);

    it('is a swarm, which bites every eight ticks and is outrun', async () => {
        bringEvent(me(), 'swarm');
        const { observations } = await time.advance(82);
        const bites = observations.filter(o => o.type === 'self.hit');
        expect(bites.length).toBeGreaterThanOrEqual(9);
        expect(new Set(bites.slice(1).map((bite, index) => bite.tick - bites[index].tick))).toEqual(new Set([8]));
        expect(bites.every(bite => Number(bite.damage) <= 2)).toBe(true);
        expect(combatStateOf(me()).target).toBeNull();

        me().teleport(new Position(FIELD.x + 12, FIELD.y, 0));
        await time.advance(25);
        expect(visitor('rs:swarm')).toBeUndefined();
        expect((await time.advance(10)).observations.some(o => o.type === 'self.hit')).toBe(false);
    }, 120_000);

    it('takes a turn at a skill when its chance is due, and nothing is lost by it', async () => {
        me().giveItem(gameId('rs:raw_shrimp'));
        makeEventDue(me());
        await player.openTab(3);
        await time.advance(1);
        const cook = async (): Promise<void> => {
            const range = `object:${RANGE}@${FIELD.x},${FIELD.y + 1}`;
            await player.click('item:0', 'Use');
            const use = (await player.menuFor(range)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(range, use.option);
            await time.advance(6);
        };
        await cook();
        expect(held('rs:raw_shrimp')).toBe(1);
        expect(eventWith(me())).toBeDefined();
        await isLetBe();
        // Used again, it is cooked: the chance was one
        me().inventory.clear();
        me().giveItem(gameId('rs:raw_shrimp'));
        await player.openTab(3);
        await time.advance(1);
        await cook();
        expect(held('rs:raw_shrimp')).toBe(0);
    }, 120_000);

    it('comes again to one who logs out on it', async () => {
        bringEvent(me(), 'genie');
        await time.advance(5);
        const first = visitor('rs:genie')!;
        await scene.relog(time);
        await time.advance(3);
        const again = scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:genie' && npc !== first);
        expect(again).toHaveLength(1);
        expect(apart(again[0])).toBe(1);
        await time.advance(25);
        // The first, whose player went, has wept and gone
        expect(first.exists).toBe(false);
        await talk(player, 'Genie');
        await time.advance(10);
        expect(held(LAMP)).toBe(1);
    }, 180_000);

    it("comes by the player's own clock, once nothing is open in front of them", async () => {
        await scene.relog(time);
        const cameAt = scene.world.currentTick;
        serverConfig.randomEvents = true;
        try {
            const keypad = widgets.bank.pinKeypadWidget.widgetId;
            me().interfaceState.openWidget(keypad, { slot: 'screen' });
            await time.advance(cameAt + 510 - scene.world.currentTick);
            // Whatever the draw of these five minutes was
            makeEventDue(me());
            await time.advance(5);
            expect(eventWith(me())).toBeUndefined();
            me().interfaceState.closeAllSlots();
            await time.advance(2);
            expect(eventWith(me())).toBeDefined();
        } finally {
            serverConfig.randomEvents = false;
            await isLetBe();
        }
    }, 300_000);
});
