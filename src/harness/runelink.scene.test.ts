import { Position } from '@engine/world/position';
import { GAMES } from '@plugins/minigames/games-room/games';
import { matchOf } from '@plugins/minigames/games-room/match';
import { COLUMN_BUTTONS, RUNELINK, beginRunelink } from '@plugins/minigames/games-room/runelink';
import { tableAt } from '@plugins/minigames/games-room/tables';
import type { PlayerChannel } from './player';
import { Option, boardGamers } from './util/board-games';
import { placeBystander } from './util/bystander';
import { clickInView } from './util/click-in-view';

/**
 * Runelink in the Burthorpe Games Room between two clients: from the challenge to four in a row, a draw, giving up, a move made for one whose time is up, and
 * every way of going away in the middle of it (Jagex's manual, article 1978, 2 November 2006; Lost City 377).
 */
describe('Runelink', () => {
    const { play, end } = RUNELINK;
    const TABLE = { inUse: 4653, empty: 4651 };
    const INVENTORY_TAB = 3;
    /** Sitting, the two ways of pondering, and the hand that goes out: each stays on a player until it is ended. */
    const AT_THE_BOARD = [1351, 1352, 1353, 1354];
    const d = boardGamers(RUNELINK);

    /** A rune into a column, by whoever's turn it is. */
    const put = async (channel: PlayerChannel, column: number): Promise<void> => d.click(channel, play.widgetId, COLUMN_BUTTONS[column]);
    const putInTurn = async (columns: number[]): Promise<void> => {
        for (const column of columns) {
            await put((await d.turns()).mover, column);
        }
    };
    const moveLine = (channel: PlayerChannel) => d.textOf(channel, play.widgetId, play.move);
    const runes = async (channel: PlayerChannel, widgetId: number, child: number): Promise<number> =>
        ((await d.open(channel)).find(({ id }) => id === ((widgetId << 16) | child))?.items ?? []).length;
    const tables = async (channel: PlayerChannel, id: number) =>
        (await channel.look(20)).entities.filter(each => each.type === 'object' && each.id === id);
    const movement = async (channel: PlayerChannel): Promise<number | null> => (await channel.look(0)).self.animation;
    const standFree = async (): Promise<void> => {
        for (const [channel, player] of [
            [d.first, d.one()],
            [d.second, d.two()],
        ] as const) {
            expect(d.isInTheRoom(player)).toBe(true);
            expect(matchOf(player)).toBeUndefined();
            expect(AT_THE_BOARD).not.toContain(await movement(channel));
            expect((await channel.look(0)).interfaces.tabs[INVENTORY_TAB]).toBeGreaterThan(0);
        }
    };

    beforeAll(async () => {
        await d.beginInTheHall(1978);
    }, 240_000);

    afterAll(async () => {
        await d.scene.destroy();
    });

    it('is agreed on by both, and the one who takes it up may only choose their rune', async () => {
        await d.ask([Option.TWO_MINUTES]);
        const { options } = GAMES.runelink;
        expect(await d.screenOf(d.second)).toBe(options);
        expect((await d.chat(d.second)).join()).toContain('(1000) wants a ranked game of Runelink, 2 minutes per move.');
        for (const [option, words] of [
            [Option.FIFTEEN_SECONDS, 'You can not change the time per move when accepting a challenge.'],
            [Option.RANKED, 'You can not change the ranked option when accepting a challenge.'],
            [Option.FIRE, 'Your opponent is using this piece, please choose another.'],
        ] as const) {
            await d.click(d.second, options, option);
            expect(await d.chat(d.second)).toContain(words);
        }
        await d.click(d.second, options, Option.CHALLENGE);
    }, 200_000);

    it('has them sit across from each other at a table, with the board and nothing else', async () => {
        const [one, two] = [d.one().position, d.two().position];
        const [across, down] = [Math.abs(one.x - two.x), Math.abs(one.y - two.y)];
        expect([0, 2]).toContain(across);
        expect([0, 2]).toContain(down);
        expect(across + down).toBeGreaterThan(0);
        expect(tableAt({ x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 })).toBeDefined();
        for (const channel of [d.first, d.second]) {
            expect(await d.screenOf(channel)).toBe(play.widgetId);
            const names = [await d.textOf(channel, play.widgetId, play.names[0]), await d.textOf(channel, play.widgetId, play.names[1])];
            expect(names).toEqual([`${d.two().displayName} (1000)`, `${d.one().displayName} (1000)`]);
            const { interfaces } = await channel.look(0);
            expect(interfaces.tabs[INVENTORY_TAB]).toBeLessThanOrEqual(0);
            expect(AT_THE_BOARD).toContain(await movement(channel));
            expect(await tables(channel, TABLE.inUse)).toHaveLength(1);
        }
    }, 120_000);

    it('has them put a rune into a column in turn', async () => {
        const { mover, other } = await d.turns();
        expect([await moveLine(mover), (await moveLine(other)) || null]).toEqual(['You move first!', null]);
        await put(other, 0);
        expect(await moveLine(other)).toBe('It is not your turn!');
        await put(mover, 0);
        expect((await d.turns()).mover).toBe(other);
        for (const channel of [d.first, d.second]) {
            expect(await runes(channel, play.widgetId, play.board)).toBe(1);
        }
        await putInTurn([0, 0, 0, 0, 0]);
        await put(mover, 0);
        expect(await moveLine(mover)).toBe('This column is full!');
        expect((await d.turns()).mover).toBe(mover);
    }, 200_000);

    it('is won by four in a row, and moves the ranks', async () => {
        const { mover, other } = await d.turns();
        await putInTurn([1, 2, 1, 2, 1, 3, 1]);
        expect(await d.endOf(mover)).toEqual(['You win!', 'Player got four in a row!', 'Rank change: +50']);
        expect(await d.endOf(other)).toEqual(['You lose!', 'Player got four in a row!', 'Rank change: -50']);
        expect(await runes(mover, end.widgetId, end.board)).toBe(13);
        expect(d.ranks()).toEqual(mover === d.first ? [1050, 950] : [950, 1050]);
        await standFree();
        expect(await tables(d.first, TABLE.inUse)).toHaveLength(0);
    }, 200_000);

    it('is a draw when both ask for one, and the next move wipes the asking', async () => {
        await d.together();
        await d.sitDown([Option.RANKED]);
        const before = d.ranks();
        const offer = play.offerDraw;
        await d.click(d.first, play.widgetId, offer);
        expect(await d.textOf(d.first, play.widgetId, play.draw)).toBe('Asking opponent for a draw...');
        expect(await d.textOf(d.second, play.widgetId, play.draw)).toBe('Your opponent asked for a draw.');
        await putInTurn([0]);
        expect((await d.textOf(d.second, play.widgetId, play.draw)) || null).toBeNull();
        await d.click(d.second, play.widgetId, offer);
        expect(await d.screenOf(d.second)).toBe(play.widgetId);
        await d.click(d.first, play.widgetId, offer);
        for (const channel of [d.first, d.second]) {
            expect(await d.endOf(channel)).toEqual(["It's a draw!", 'A draw was agreed.', null]);
        }
        expect(d.ranks()).toEqual(before);
        await standFree();
    }, 200_000);

    it('moves for one whose time is up', async () => {
        await d.together();
        await d.sitDown([Option.FIFTEEN_SECONDS]);
        const { other } = await d.turns();
        await d.time.advance(25);
        expect((await d.turns()).mover).toBe(other);
        expect(await runes(other, play.widgetId, play.board)).toBe(1);
    }, 200_000);

    it('is lost by one who resigns, with no rank moved so early on', async () => {
        const before = d.ranks();
        const resign = 93;
        await d.click(d.first, play.widgetId, resign);
        expect(await d.endOf(d.first)).toEqual(['You lose!', 'Player resigned.', null]);
        expect(await d.endOf(d.second)).toEqual(['You win!', 'Player resigned.', null]);
        expect(d.ranks()).toEqual(before);
        await standFree();
    }, 120_000);

    it('is lost by one who is carried off', async () => {
        d.atFirstRank();
        await d.together();
        await d.sitDown([]);
        await putInTurn([0, 1, 0, 1]);
        // By hand: with the side tabs away no click of a player's own teleports them
        d.one().teleport(new Position(3222, 3222, 0));
        await d.time.advance(3);
        expect(d.ranks()).toEqual([950, 1050]);
        expect(await d.endOf(d.second)).toEqual(['You win!', 'Player resigned.', 'Rank change: +50']);
        expect(d.one().position).toMatchObject({ x: 3222, y: 3222 });
        expect((await d.first.look(0)).interfaces.tabs[INVENTORY_TAB]).toBeGreaterThan(0);
        for (const channel of [d.first, d.second]) {
            expect(AT_THE_BOARD).not.toContain(await movement(channel));
        }
    }, 200_000);

    it('is looked on at by a click on its table', async () => {
        const { x, y } = GAMES.runelink.room;
        const { player, leave } = await placeBystander(d.scene.world, 'bystander', new Position(x + 2, y + 2, 0));
        const terms = { game: GAMES.runelink, time: 3, ranked: false };
        // By hand: the third player has no client to be challenged on, and the second is brought to the tables
        beginRunelink(terms, { player: d.one(), piece: 1 }, { player, piece: 2 });
        const table = d.one().position;
        d.two().interfaceState.closeAllSlots();
        d.two().teleport(new Position(2199, 4951, 0));
        await d.time.advance(3);
        const inUse = (await tables(d.second, TABLE.inUse))[0];
        await clickInView(d.second, d.time, inUse.ref, 'View-game');
        await d.time.advance(12);
        expect(await d.screenOf(d.second)).toBe(end.widgetId);
        expect(await d.textOf(d.second, end.widgetId, end.names[1])).toBe(d.one().displayName);
        if (matchOf(player)!.turn === matchOf(player)!.seatOf(d.one())) {
            await put(d.first, 6);
            expect(await runes(d.second, end.widgetId, end.board)).toBe(1);
        }
        expect(d.one().position).toEqual(table);
        matchOf(player)!.resign(player);
        await d.time.advance(2);
        expect(await d.textOf(d.second, end.widgetId, end.outcome)).toBe(`${d.one().displayName} has won!`);
        await d.time.advance(15);
        expect(await d.screenOf(d.second)).toBeNull();
        leave();
    }, 200_000);

    it("is nobody's when the server stops, who are not left on their stools", async () => {
        d.atFirstRank();
        const [one, two] = [d.one(), d.two()];
        beginRunelink({ game: GAMES.runelink, time: 3, ranked: true }, { player: one, piece: 1 }, { player: two, piece: 2 });
        await d.time.advance(2);
        await putInTurn([0, 1, 0, 1]);
        d.scene.world.shutdown();
        for (const player of [one, two]) {
            expect(player.savedMetadata.boardGameRanks).toEqual({});
            expect(d.isInTheRoom(player)).toBe(true);
        }
    }, 200_000);
});
