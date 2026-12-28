import { gameId, widgets } from '@engine/config/config-handler';
import { tabIndex } from '@engine/interface/interface-state';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { CORNERS, letsThrough } from '@plugins/random-events/maze.plugin';
import { ESSENCE_MINE_EXITS, essenceMineExit } from '@plugins/skills/runecrafting/essence-mine.plugin';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { fillPack } from './util/full-pack';
import { leaveRoom } from './util/leave-room';
import { tabsOpen } from './util/tabs-open';

/**
 * What else the Mysterious Old Man has for a player, and what the Teleportation Matrix does (plans/server/review/random-events.md,
 * part 6): the maze, walked to its middle from the corner they land in, the strange box, and the Lost and Found office. And what comes
 * of a wrong answer, a wrong lever, a box that is got rid of, time run out, a logout and a death.
 */
const FIELD = new Position(3222, 3218, 0);
const DOORS = [3628, 3629, 3630, 3631, 3632];
const SHRINE = '3634@2911,4575';
/** Just inside the last door, on the shrine's own edge, from where it is touched (OSRS, 1764). */
const AT_SHRINE = new Position(2911, 4576, 0);
const LEFT = 531;
const CUBE = 190;
const VARROCK = 12;
const HIGH_ALCHEMY = 26;
const OFFICE = new Position(2338, 4747, 0);
const LEVERS = ['8994@2339,4747', '8995@2338,4748', '8996@2336,4747', '8997@2338,4745'];

describe('what the old man and the Teleportation Matrix have for a player', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const pack = (): string => JSON.stringify(me().inventory.items);
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const varp = (id: number): number => me().metadata.configs?.[id] ?? 0;
    const oldMen = (): Npc[] =>
        scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key.startsWith('rs:mysterious_old_man'));
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const lines = (seen: Observation[]): string[] => seen.filter(o => o.type === 'npc.chat').map(o => String(o.text));
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const clickPart = (window: number, child: number): Promise<unknown> => player.click(`widget:${(window << 16) | child}`);

    interface Door {
        id: number;
        x: number;
        y: number;
        from: Position;
    }
    const SIDES: [number, number][] = [
        [-1, 0],
        [0, 1],
        [1, 0],
        [0, -1],
    ];
    /** The door between two tiles that lets a player through from the one to the other. */
    const doorBetween = (from: Position, side: number): Door | undefined => {
        const [dx, dy] = SIDES[side];
        const across = new Position(from.x + dx, from.y + dy, 0);
        for (const [at, faces, fromAcross] of [
            [from, side, false],
            [across, (side + 2) % 4, true],
        ] as const) {
            for (const id of DOORS) {
                const { object } = scene.world.findObjectAtLocation(me(), id, at);
                if (object && object.orientation === faces && letsThrough(`rs:object/${id}`, fromAcross)) {
                    return { id, x: at.x, y: at.y, from };
                }
            }
        }
        return undefined;
    };
    /** The doors on the way from a corner to the shrine, as the server's own map and the doors' rules have it. */
    const wayFrom = (corner: Position): Door[] => {
        const came = new Map<string, { from: Position; door?: Door }>([[corner.key, { from: corner }]]);
        const next = [corner];
        for (let tile = next.shift(); tile; tile = next.shift()) {
            if (tile.equals(AT_SHRINE)) {
                const doors: Door[] = [];
                for (let at = tile; !at.equals(corner); at = came.get(at.key)!.from) {
                    const { door } = came.get(at.key)!;
                    if (door) {
                        doors.unshift(door);
                    }
                }
                return doors;
            }
            for (let side = 0; side < SIDES.length; side++) {
                const to = new Position(tile.x + SIDES[side][0], tile.y + SIDES[side][1], 0);
                if (came.has(to.key)) {
                    continue;
                }
                const door = me().pathfinding.canStep(tile, to) ? undefined : doorBetween(tile, side);
                if (door || me().pathfinding.canStep(tile, to)) {
                    came.set(to.key, { from: tile, door });
                    next.push(to);
                }
            }
        }
        throw new Error(`No way to the shrine from ${corner.key}`);
    };

    const inTheMaze = async (): Promise<void> => {
        expect(bringEvent(me(), 'maze')).toBe(true);
        const seen = await until(() => !inTheWorld(), 12);
        expect(lines(seen)).toEqual(["Aha, you'll do Harness!"]);
        await talk.until('You need to reach the maze centre', 10);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2217 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50, magic: 70 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        oldMen().forEach(npc => npc.despawn());
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        me().skills.setLevel('magic', 70);
        await time.advance(2);
        expect(inTheWorld()).toBe(true);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a maze: a way to the shrine from every corner, and less of the reward with every tick', async () => {
        await inTheMaze();
        const landed = me().position.copy();
        expect(CORNERS.some(corner => corner.equals(landed))).toBe(true);
        expect(CORNERS.map(corner => wayFrom(corner).length).every(doors => doors > 10)).toBe(true);
        await talk.answer('Click here to continue');
        await time.advance(1);
        expect((await player.varp(LEFT)).value).toBeGreaterThanOrEqual(99);

        let first = true;
        for (const { id, x, y, from } of wayFrom(landed)) {
            await player.walkTo(from.x, from.y);
            await until(() => me().position.equals(from), 60);
            await clickInView(player, time, `object:${id}@${x},${y}`, 'Open');
            await until(() => !me().position.equals(from), 6);
            if (first) {
                // The first lets one back again; and a plain wall leads nowhere
                first = false;
                const beyond = me().position.copy();
                await clickInView(player, time, `object:${id}@${x},${y}`, 'Open');
                await until(() => me().position.equals(from), 6);
                await clickInView(player, time, `object:${id}@${x},${y}`, 'Open');
                await until(() => me().position.equals(beyond), 6);
            }
        }
        const left = varp(LEFT);
        expect(left).toBeGreaterThan(0);
        expect(left).toBeLessThan(100);
        await clickInView(player, time, `object:${SHRINE}`, 'Touch');
        // Seven ticks from the touch
        const seen = await until(inTheWorld, 60);
        expect(seen.some(o => o.type === 'self.animation' && Number(o.id) === 862)).toBe(true);
        expect(me().position.equals(FIELD)).toBe(true);
        const things = me().inventory.items.filter(Boolean);
        expect(things.length).toBeGreaterThanOrEqual(1);
        expect(things.length).toBeLessThanOrEqual(3);
        expect(eventWith(me())).toBeUndefined();
    }, 900_000);

    it('has nothing left for one who takes more than five minutes, but lets them out', async () => {
        await inTheMaze();
        await talk.answer('Click here to continue');
        await time.advance(2);
        expect(varp(LEFT)).toBeGreaterThanOrEqual(99);
        await time.advance(502);
        expect(varp(LEFT)).toBe(0);
        me().jumpTo(AT_SHRINE.copy());
        await time.advance(2);
        await clickInView(player, time, `object:${SHRINE}`, 'Touch');
        await until(inTheWorld, 20);
        expect(me().inventory.items.filter(Boolean)).toEqual([]);
    }, 300_000);

    it('has a chest with something in it, at a hundredth part of the reward', async () => {
        await inTheMaze();
        await talk.answer('Click here to continue');
        me().jumpTo(new Position(2890, 4598, 0));
        await time.advance(2);
        const before = varp(LEFT);
        await clickInView(player, time, 'object:3635@2890,4599', 'Open');
        await until(() => me().inventory.items.some(Boolean), 6);
        await talk.until("You've found", 5);
        expect(before - varp(LEFT)).toBeGreaterThanOrEqual(1);
        dealDamage(me(), { damage: 99 });
        await until(inTheWorld, 15);
        expect(me().position.equals(FIELD)).toBe(true);
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
    }, 300_000);

    it('has the chest send to the bank what the pack has no room for', async () => {
        await inTheMaze();
        await talk.answer('Click here to continue');
        me().jumpTo(new Position(2890, 4598, 0));
        fillPack(me());
        me().bank.clear();
        await time.advance(2);
        await clickInView(player, time, 'object:3635@2890,4599', 'Open');
        await talk.until("You've found", 8);
        expect((await talk.text()).join(' ')).toMatch(/The chest has sent (it|them) to your bank account\./);
        expect(me().bank.items.filter(Boolean)).toHaveLength(1);
        expect(held('rs:jug')).toBe(28);
    }, 300_000);

    it('is a box with a question, which makes another of itself until the last is answered', async () => {
        expect(bringEvent(me(), 'strange box')).toBe(true);
        const seen = await until(() => held('rs:strange_box') === 1, 8);
        expect(lines(seen)).toEqual(['Greetings Harness!', "Here you go Harness, it's all yours!"]);
        await talk.until('You have been given a Mysterious box!', 3);
        await talk.answer('Click here to continue');
        await time.advance(8);
        expect(oldMen()).toEqual([]);
        expect(eventWith(me())).toBeUndefined();

        // The client knows the question and the pictures; the answer is on the side they share
        const answer = async (right: boolean): Promise<Observation[]> => {
            await player.openTab(3);
            await time.advance(1);
            const slot = me().inventory.items.findIndex(item => item?.itemId === gameId('rs:strange_box'));
            await player.click(`item:${slot}`, 'Open');
            const shown = (await time.advance(2)).observations;
            expect(me().interfaceState.widgetOpen('screen', CUBE)).toBe(true);
            const pictures = shown.filter(o => o.type === 'message.SetWidgetItemModel').map(o => Number(o.itemId));
            expect(pictures).toHaveLength(6);
            const names = ['Circle', 'Hexagon', 'Square', 'Star', 'Triangle'];
            const ofSide = (side: number): { shape: string; number: number } => {
                const [shape, number] = pictures
                    .filter(id => Math.floor((id - 7005) / 15) === side)
                    .map(id => (id - 7005) % 15)
                    .sort((a, b) => a - b);
                return { shape: names[shape], number: number - 5 };
            };
            const text = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
            const question = text.find(line => line.includes('?'))!;
            const side = [0, 1, 2].findIndex(each =>
                question.startsWith('What') ? question.includes(ofSide(each).shape) : question.includes(` ${ofSide(each).number}?`),
            );
            expect(side).toBeGreaterThanOrEqual(0);
            await clickPart(CUBE, 7 + (right ? side : (side + 1) % 3));
            return (await time.advance(2)).observations;
        };
        expect(said(await answer(false))).toContain('Oh dear, you have answered the question incorrectly and so the cube has');
        expect(held('rs:strange_box')).toBe(2);
        expect(said(await answer(true))).toContain('You have completed this cube, but there are more for you to do.');
        expect(held('rs:strange_box')).toBe(1);

        // Left alone, dropped, put away and made gold of: one more each time, and never fewer
        const waiting = await until(() => held('rs:strange_box') === 2, 160);
        // The line comes with the next tick
        const waited = said([...waiting, ...(await time.advance(1)).observations]);
        expect(waited).toContain('Oh dear, you have taken so long that the cube has replicated.');
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Drop');
        await time.advance(1);
        expect(held('rs:strange_box')).toBe(3);
        openBankInterface({ player: me() } as Parameters<typeof openBankInterface>[0]);
        await time.advance(2);
        const { widgetId, containerId } = widgets.bank.tabWidget;
        const panel = Object.values((await player.interfaces()).widgets)
            .flat()
            .find(widget => widget?.id === (widgetId << 16) + containerId)!;
        await player.menuPick(panel.x + 16, panel.y + 16, 'Deposit 1');
        await time.advance(1);
        expect(held('rs:strange_box')).toBe(4);
        expect(me().bank.has(gameId('rs:strange_box'))).toBe(false);
        me().interfaceState.closeAllSlots();
        await time.advance(1);
        me().giveItem({ itemId: gameId('rs:nature_rune'), amount: 1 });
        me().giveItem({ itemId: gameId('rs:fire_rune'), amount: 5 });
        await player.openTab(6);
        await time.advance(1);
        await clickPart(192, HIGH_ALCHEMY);
        await time.advance(1);
        await player.openTab(3);
        await time.advance(1);
        const cast = (await player.menuFor('item:0')).menu.find(each => each.option.startsWith('Cast'))!;
        await player.click('item:0', cast.option);
        await time.advance(2);
        expect(held('rs:strange_box')).toBe(5);
        expect([held('rs:coins'), held('rs:nature_rune')]).toEqual([0, 1]);
        ['rs:nature_rune', 'rs:fire_rune'].forEach(rune => me().removeFirstItem(rune));

        for (let boxes = held('rs:strange_box'); boxes > 0; boxes--) {
            await answer(true);
            await time.advance(1);
        }
        const [prize] = me().inventory.items.filter(Boolean);
        expect(prize).toBeDefined();
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
    }, 300_000);

    it('fills a pack with boxes no further than its free slots, and pushes nothing out', async () => {
        fillPack(me(), { 'rs:coins': 500 });
        const jug = me().inventory.items.findIndex(item => item?.itemId === gameId('rs:jug'));
        me().inventory.set(jug, null);
        const jugs = held('rs:jug');
        expect(bringEvent(me(), 'strange box')).toBe(true);
        await until(() => held('rs:strange_box') === 1, 8);
        await talk.until('You have been given a Mysterious box!', 3);
        await talk.answer('Click here to continue');
        await until(() => held('rs:strange_box') === 2, 160);
        expect([held('rs:jug'), held('rs:coins')]).toEqual([jugs, 500]);
        // Room made is taken by one of the heap
        me().inventory.set(me().inventory.findIndex(gameId('rs:jug')), null);
        await time.advance(18);
        expect(
            me()
                .inventory.items.filter(item => item?.itemId === gameId('rs:strange_box'))
                .map(item => item!.amount),
        ).toEqual([1, 1]);
        // They stay through a logout, and go on
        await scene.relog(time);
        expect(held('rs:strange_box')).toBe(2);
        await until(() => held('rs:strange_box') === 3, 160);
        // No other box comes to one who has some, nor to a full pack
        expect(bringEvent(me(), 'strange box')).toBe(false);
        fillPack(me());
        expect(bringEvent(me(), 'strange box')).toBe(false);
    }, 300_000);

    const teleports = async (runes: Record<string, number>): Promise<void> => {
        for (const [key, amount] of Object.entries(runes)) {
            me().giveItem({ itemId: gameId(key), amount });
        }
        const spent = Object.entries(runes).map(([key, amount]) => ({ itemId: gameId(key), amount }));
        expect(bringEvent(me(), 'lost and found', { work: 'spells', teleport: { runes: spent } })).toBe(true);
        await player.openTab(6);
        await time.advance(1);
        await clickPart(192, VARROCK);
        await until(() => !inTheWorld(), 10);
        expect(me().position.equals(OFFICE)).toBe(true);
        await time.advance(3);
    };
    /** Which lever is unlike the others, by what the client is told of them. */
    const oddLever = (): number => {
        const shapes = [0, 5, 10, 15].map(shift => (varp(LEFT) >> shift) & 31);
        return shapes.findIndex(shape => shapes.filter(each => each === shape).length === 1);
    };

    it('is an office for lost teleporters: the odd lever has them go on, a wrong one costs them ten levels of Magic', async () => {
        const runes = { 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 };
        await teleports(runes);
        expect(held('rs:law_rune')).toBe(0);
        await talk.until('operate the odd appendage out', 5);
        // The film of 8 June 2007 (BX_WYBKR-MU)
        expect(await tabsOpen(player)).toHaveLength(Object.keys(tabIndex).length);
        const wrong = (oddLever() + 1) % 4;
        await clickInView(player, time, `object:${LEVERS[wrong]}`, 'Operate');
        await until(() => me().skills.magic.level === 60, 5);
        await talk.until('ODD appendage', 5);
        await scene.relog(time);
        await time.advance(3);
        expect(me().position.equals(OFFICE)).toBe(true);
        await clickInView(player, time, `object:${LEVERS[oddLever()]}`, 'Operate');
        await until(inTheWorld, 12);
        const { x, y } = me().position;
        expect(Math.max(Math.abs(x - 3212), Math.abs(y - 3424))).toBeLessThanOrEqual(5);
        for (const [key, amount] of Object.entries(runes)) {
            expect(held(key)).toBe(amount);
        }
        await talk.until('Please accept these runes in way of recompense.', 5);
        expect(eventWith(me())).toBeUndefined();
        await player.camera('up', 1);
    }, 300_000);

    it('goes on to the essence mine, with some essence in banknotes and the way back known', async () => {
        const { x, y, level } = ESSENCE_MINE_EXITS.aubury;
        me().teleport(new Position(x, y, level));
        await time.advance(3);
        const aubury = await scene.world.spawnNpc('rs:aubury', new Position(x + 1, y, level), 'SOUTH', 0, me().instance, {
            respawn: false,
        });
        expect(bringEvent(me(), 'lost and found', { work: 'essence mine', teleport: { runes: [] } })).toBe(true);
        const { teleportToEssenceMine } = await import('@plugins/skills/runecrafting/essence-mine.plugin');
        void teleportToEssenceMine(me(), aubury, 'aubury');
        await until(() => !inTheWorld(), 12);
        await time.advance(3);
        await clickInView(player, time, `object:${LEVERS[oddLever()]}`, 'Operate');
        await until(inTheWorld, 12);
        expect([me().position.x >> 6, me().position.y >> 6]).toEqual([45, 75]);
        expect(held('rs:rune_essence:noted')).toBeGreaterThanOrEqual(8);
        expect(held('rs:rune_essence:noted')).toBeLessThanOrEqual(13);
        expect(essenceMineExit(me()).equals(ESSENCE_MINE_EXITS.aubury)).toBe(true);
    }, 300_000);
});
