import { Position } from '@engine/world/position';
import { GAMES } from '@plugins/minigames/games-room/games';
import type { PlayerChannel } from './player';
import { clickInView } from './util/click-in-view';
import { duellists } from './util/duellists';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * The Burthorpe Games Room without a game yet: its doors, its challenge rooms with one's rank, the ladder of the experienced, and the challenge with the four
 * games to choose from (Jagex's manual, article 1978, 2 November 2006; films of October and November 2007).
 */
describe('the Burthorpe Games Room', () => {
    const HALL = { x: 2207, y: 4941 };
    const SELECT = 31;
    const Child = { SELECT: 67, RUNEVERSI: 88, RANKS: [80, 81, 86, 89] };
    const RUNELINK_OVERLAY = 38;
    const LADDER_UP = 4643;
    const LARGE_DOOR = 4629;
    const INTO_RUNELINK = { x: 2217, y: 4943 };
    const IN_RUNELINK = { x: 2218, y: 4939 };
    const d = duellists();

    const use = async (id: number, option: string): Promise<void> => {
        const thing = (await d.first.look(12)).entities.find(each => each.type === 'object' && each.id === id)!;
        await clickInView(d.first, d.time, thing.ref, option);
        await d.time.advance(6);
    };
    const overlay = async (channel: PlayerChannel) => ((await channel.interfaces()).widgets.walkable ?? []).map(({ id }) => id >> 16);

    beforeAll(async () => {
        await d.begin(1978, { at: HALL }, { at: { x: HALL.x + 1, y: HALL.y } });
    }, 240_000);

    afterAll(async () => {
        await d.scene.destroy();
    });

    it('has large doors that open inwards to the tables', async () => {
        await use(LARGE_DOOR, 'Open');
        await d.first.walkTo(2207, 4945);
        await d.time.advance(6);
        expect(d.one().position).toMatchObject({ x: 2207, y: 4945 });
        await d.first.walkTo(2207, 4941);
        await d.time.advance(6);
        expect(d.one().position).toMatchObject({ x: 2207, y: 4941 });
    }, 120_000);

    it('has players challenge each other, by their ranks in four games', async () => {
        expect(await d.optionsOn(d.first, d.scene.secondUsername)).toContain('Challenge');
        await d.first.click((await d.seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
        await d.time.advance(3);
        expect(await d.screenOf(d.first)).toBe(SELECT);
        for (const child of Child.RANKS) {
            expect(await d.textOf(d.first, SELECT, child)).toBe('1000 vs 1000');
        }
        await d.click(d.first, SELECT, Child.RUNEVERSI);
        expect((await d.first.varp(261)).value).toBe(GAMES.runeversi.place);
        await d.click(d.first, SELECT, Child.SELECT);
        expect(await d.chat(d.first)).toContain('Nothing interesting happens.');
        expect(await d.screenOf(d.first)).toBe(SELECT);
    }, 120_000);

    it("shows one's rank in a game's own room, to oneself and on the player", async () => {
        d.one().interfaceState.closeAllSlots();
        await d.time.advance(1);
        // Through both doorways to the tables, and by a single door into the room
        const opened = await walkOnFoot(d.first, d.time, IN_RUNELINK);
        expect(opened.map(({ at }) => at)).toContainEqual(expect.objectContaining(INTO_RUNELINK));
        expect(await overlay(d.first)).toContain(RUNELINK_OVERLAY);
        expect(d.one().skillTotal).toBe(1000);
        await walkOnFoot(d.second, d.time, { x: IN_RUNELINK.x + 1, y: IN_RUNELINK.y });
        const { menu } = await d.second.menuFor((await d.seen(d.second, d.scene.username)).ref);
        expect(JSON.stringify(menu)).toContain('skill-1000');
    }, 200_000);

    it('keeps the room above to those of experience', async () => {
        await use(LADDER_UP, 'Climb-up');
        expect(await d.chat(d.first)).toContain('You need a Runelink rank of at least 1500 to climb this ladder.');
        d.one().savedMetadata.boardGameRanks = { runelink: 1500 };
        await use(LADDER_UP, 'Climb-up');
        expect(d.one().position.level).toBe(1);
        expect(await overlay(d.first)).toContain(RUNELINK_OVERLAY);
    }, 200_000);

    it('shows the rank to one who logs in there, too', async () => {
        await d.scene.relog(d.time);
        await d.time.advance(3);
        expect(await overlay(d.first)).toContain(RUNELINK_OVERLAY);
        expect(d.one().skillTotal).toBe(1500);
    }, 120_000);

    it('takes all of it back from one who leaves', async () => {
        // By hand: the way out is the castle's stairs, which are another scene's
        d.one().teleport(new Position(3222, 3222, 0));
        await d.time.advance(3);
        expect(d.one().skillTotal).toBe(0);
        expect(await overlay(d.first)).not.toContain(RUNELINK_OVERLAY);
    }, 120_000);

    it('has one who comes straight from the Duel Arena challenge as well, and the other way', async () => {
        const [grounds, hall] = [new Position(3363, 3260, 0), new Position(HALL.x, HALL.y - 1, 0)];
        // By hand: a games necklace goes from the one to the other, and a ring of duelling back
        for (const place of [grounds, hall, grounds, hall]) {
            d.one().teleport(place);
            d.two().teleport(new Position(place.x + 1, place.y, 0));
            await d.time.advance(3);
            expect(await d.optionsOn(d.first, d.scene.secondUsername)).toContain('Challenge');
        }
        d.one().teleport(new Position(3222, 3222, 0));
        d.two().teleport(new Position(3223, 3222, 0));
        await d.time.advance(3);
        expect(await d.optionsOn(d.first, d.scene.secondUsername)).not.toContain('Challenge');
    }, 200_000);
});
