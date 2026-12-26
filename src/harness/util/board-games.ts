import type { Player } from '@engine/world/actor/player/player';
import { gameOfRoom } from '@plugins/minigames/games-room/games';
import type { GameSet } from '@plugins/minigames/games-room/match';
import { rankOf } from '@plugins/minigames/games-room/ranks';
import { CLICK_TICKS, duellists } from './duellists';

/** What the scenes of the Games Room's games share: two clients in its hall, and the way from a challenge to the table. */
const HALL = { x: 2207, y: 4941 };
const SELECT_WINDOW = 31;
const Select = { GAME: { draughts: 76, runelink: 77, runesquares: 84, runeversi: 87 }, SELECT: 67 };
export const Option = {
    FIFTEEN_SECONDS: 80,
    TWO_MINUTES: 79,
    FIRE: 86,
    WATER: 100,
    RANKED: 111,
    CHALLENGE: 67,
};

export const boardGamers = (set: GameSet) => {
    const d = duellists();
    const { game, play, end } = set;

    const begin = (seed: number): Promise<void> => d.begin(seed, { at: HALL }, { at: { x: HALL.x + 1, y: HALL.y } });

    /** The first asks for a game with these options, and the second takes it up from the chatbox. */
    const ask = async (options: number[]): Promise<void> => {
        await d.first.click((await d.seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
        await d.time.advance(CLICK_TICKS);
        await d.click(d.first, SELECT_WINDOW, Select.GAME[game.key]);
        await d.click(d.first, SELECT_WINDOW, Select.SELECT);
        for (const option of options) {
            await d.click(d.first, game.options, option);
        }
        await d.click(d.first, game.options, Option.CHALLENGE);
        await d.takeUpChallenge();
    };
    const sitDown = async (options: number[]): Promise<void> => {
        await ask(options);
        await d.click(d.second, game.options, Option.CHALLENGE);
        expect([await d.screenOf(d.first), await d.screenOf(d.second)]).toEqual([play.widgetId, play.widgetId]);
    };

    /** Whose turn it is, by the window: them, and the other. */
    const turns = async () => {
        const isFirst = (await d.textOf(d.first, play.widgetId, play.turn)) === d.one().displayName;
        return isFirst ? { mover: d.first, other: d.second } : { mover: d.second, other: d.first };
    };

    /** What the window of the end says to one: who won, why, and what it did to their rank. */
    const endOf = async (channel: typeof d.first): Promise<(string | null)[]> => {
        expect(await d.screenOf(channel)).toBe(end.widgetId);
        const said: (string | null)[] = [];
        for (const child of [end.outcome, end.why, end.rank]) {
            said.push((await d.textOf(channel, end.widgetId, child)) || null);
        }
        return said;
    };
    const isInTheRoom = (player: Player): boolean => gameOfRoom(player.position) === game;
    const ranks = (): number[] => [rankOf(d.one(), game), rankOf(d.two(), game)];
    /** Both close what they have open, and stand where they see each other. */
    const together = async (): Promise<void> => {
        const { x, y } = game.room;
        for (const channel of [d.first, d.second]) {
            await channel.walkTo(x + (channel === d.first ? 3 : 4), y + 4);
        }
        await d.time.advance(8);
    };
    /** By hand: what a game before this one did to their ranks is forgotten. */
    const atFirstRank = (): void => {
        [d.one(), d.two()].forEach(player => {
            player.savedMetadata.boardGameRanks = {};
        });
    };

    return Object.assign(d, { beginInTheHall: begin, ask, sitDown, turns, endOf, isInTheRoom, ranks, together, atFirstRank });
};
