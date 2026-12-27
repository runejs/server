import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { isFree } from '@plugins/combat/core/squares';
import { GROUND_PLANE, type OwnedHouse, type OwnedRoom } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';
import type { PictureMenu } from './util/pick-picture';

/** The dungeon under a house through the client, as its owner builds it: down the trapdoor and the garden's entrance, a cage and who lives in it, and up again. */
describe('the dungeon under a house', () => {
    const THRONE = { x: 0, y: 1 };
    const BELOW = { ...THRONE, level: -1 };
    const ENTRANCE = { x: 1, y: 0 };
    const COINS = gameId('rs:coins');
    const ROOM_MENU = 402;
    const Id = {
        trapdoor: { shut: 13675, open: 13678 },
        cage: { place: 15352, bars: 13313 },
        floor: 15350,
        ladder: { place: 15356, oak: 13328 },
        rocnar: 13373,
        entrance: 13409,
        stairs: 15380,
        doorway: 15317,
    };
    const CORRIDOR_BUTTON = 177;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const below = (kind: string): OwnedRoom => house().rooms.find(room => room.kind === kind && room.level === -1)!;
    const plane = (): number => home.self.position.level;
    const appears = (id: number): Promise<void> => home.until(async () => (await home.see(id)).length === 1);
    const goDown = async (): Promise<void> => {
        await home.use(Id.trapdoor.shut, 'Open');
        await appears(Id.trapdoor.open);
        await home.use(Id.trapdoor.open, 'Go-down');
    };
    /** Builds the piece at this place of the menu that comes up. */
    const take = async (menu: PictureMenu, place: number): Promise<void> => {
        await home.pick(menu, place);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2573 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 85 },
            inventory: [
                { itemId: COINS, amount: 1_000_000 },
                gameId('rs:hammer'),
                gameId('rs:saw'),
                ...Array.from({ length: 15 }, () => gameId('rs:oak_plank')),
                gameId('rs:steel_bar'),
                gameId('rs:steel_bar'),
            ],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle(
            [
                { kind: 'throne_room', ...THRONE, turn: 0, pieces: { trapdoor: 'oak_trapdoor' } },
                { kind: 'garden', ...ENTRANCE, turn: 0, pieces: { centrepiece: 'dungeon_entrance' } },
            ],
            true,
        );
        await home.standIn(THRONE, { x: 1, y: 4 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has an oubliette built through the trapdoor, which opens and shuts', async () => {
        await home.use(Id.trapdoor.shut, 'Open');
        await appears(Id.trapdoor.open);
        await home.use(Id.trapdoor.open, 'Close');
        await appears(Id.trapdoor.shut);
        await goDown();
        await home.until(async () => (await home.box()).includes('Do you want to build an oubliette below the throne room?'));
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await time.advance(5);
        expect(below('oubliette')).toMatchObject({ ...BELOW, turn: 0, pieces: {} });
        expect(home.held(COINS)).toBe(850_000);
        expect(plane()).toBe(GROUND_PLANE);
    });

    it('is gone down into on the same tile', async () => {
        await goDown();
        const { x, y } = home.self.position;
        await home.until(() => plane() === GROUND_PLANE - 1);
        await time.advance(2);
        expect(Math.abs(home.self.position.x - x) + Math.abs(home.self.position.y - y)).toBeLessThanOrEqual(1);
        expect(await home.see(Id.floor)).not.toEqual([]);
        // Beside it lies what holds up the ground floor, and no one walks out onto that: a doorway in building mode is no wall
        const { map } = home.self.instance;
        const [x0, y0] = [home.self.position.x & ~7, home.self.position.y & ~7];
        for (const [dx, dy] of [
            [-8, 0],
            [8, 0],
            [0, 8],
            [0, -8],
        ]) {
            const tiles = Array.from({ length: 64 }, (_, i) => new Position(x0 + dx + (i >> 3), y0 + dy + (i & 7), GROUND_PLANE - 1));
            expect(map!.pieceAt(tiles[0])).toMatchObject({ shut: true });
            expect(tiles.filter(tile => isFree(home.self, tile))).toEqual([]);
        }
    });

    it('has nothing put in the cage before there is a cage, and then through its bars, and out again', async () => {
        await home.use(Id.floor, 'Build');
        await take(396, 6);
        await home.until(async () => (await home.box()).includes('You must build a cage before you build that.'));
        await home.choose('Click here to continue');
        await home.use(Id.cage.place, 'Build');
        await take(396, 0);
        expect(below('oubliette').pieces).toEqual({ prison: 'oak_cage' });
        await home.use(Id.cage.bars, 'Build-in');
        await take(396, 6);
        expect(below('oubliette').pieces).toEqual({ prison: 'oak_cage', floor: 'rocnar' });
        expect(await home.see(Id.rocnar)).toHaveLength(1);
        expect(home.held(COINS)).toBe(700_000);
        await home.use(Id.cage.bars, 'Build-in');
        await home.choose('Remove the contents of the oubliette');
        await home.choose('Yes');
        await time.advance(3);
        expect(below('oubliette').pieces).toEqual({ prison: 'oak_cage' });
    });

    it('has a ladder up, which opens the trapdoor', async () => {
        // Out of the cage, which was built around whoever stood on its floor
        await home.standIn(BELOW, { x: 1, y: 5 });
        await home.use(Id.ladder.place, 'Build');
        await take(394, 0);
        expect(below('oubliette').pieces.ladder).toBe('oak_ladder');
        await home.use(Id.ladder.oak, 'Climb');
        await home.until(() => plane() === GROUND_PLANE);
        await time.advance(2);
        expect(await home.see(Id.trapdoor.open)).toHaveLength(1);
    });

    it('warns of what one could not reach any more, before it takes out the way there or the room', async () => {
        const declines = async (id: number, option: string, warning: string, question: string): Promise<void> => {
            await home.use(id, option);
            await home.until(async () => (await home.box()).includes(warning));
            await home.choose('Click here to continue');
            await home.until(async () => (await home.box()).includes(question));
            await home.choose('No');
        };
        await declines(
            Id.trapdoor.open,
            'Remove',
            'If you remove this ladder you may be unable to access the room below.',
            'Really remove it?',
        );
        const basement = 'If you remove this room you may be unable to access the basement from the ground floor.';
        await declines(Id.trapdoor.open, 'Remove-room', basement, 'Remove the oubliette?');
        expect(below('oubliette').pieces.ladder).toBe('oak_ladder');
        // It stands open still
        await home.use(Id.trapdoor.open, 'Go-down');
        await home.until(() => plane() === GROUND_PLANE - 1);
        await time.advance(2);
        await declines(
            Id.ladder.oak,
            'Remove',
            'If you remove this ladder you may be unable to access the room above.',
            'Really remove it?',
        );
        // The room above by the ladder: the way down goes with it as well
        await declines(Id.ladder.oak, 'Remove-room', basement, 'Remove the throne room?');
        expect(house().rooms.some(({ kind }) => kind === 'throne_room')).toBe(true);
        expect(below('oubliette').pieces.ladder).toBe('oak_ladder');
    });

    it('is entered from the garden too, and goes on from room to room', async () => {
        await home.standIn(ENTRANCE, { x: 3, y: 1 });
        await home.use(Id.entrance, 'Enter');
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await time.advance(5);
        expect(below('dungeon_stairs')).toMatchObject({ ...ENTRANCE, level: -1 });
        await home.use(Id.entrance, 'Enter');
        await home.until(() => plane() === GROUND_PLANE - 1);
        await time.advance(2);
        expect(await home.see(Id.stairs)).toHaveLength(1);
        // One of this room's, and not of the oubliette's beyond the wall
        const west = (await home.see(Id.doorway)).find(({ at }) => at.x === GARDEN.x + 8 * ENTRANCE.x && at.y < GARDEN.y + 8)!;
        await clickInView(player, time, west.ref, 'Build');
        await home.until(async () => (await home.screen()) === ROOM_MENU);
        await player.scroll(`widget:${(ROOM_MENU << 16) | CORRIDOR_BUTTON}`);
        await home.press(ROOM_MENU, CORRIDOR_BUTTON);
        await home.choose('Build');
        await time.advance(5);
        expect(below('corridor')).toBeDefined();
        expect(home.held(COINS)).toBe(685_000);
    });

    it('loses its oubliette through the trapdoor, and warns of nothing where nothing leads there', async () => {
        await home.standIn(THRONE, { x: 1, y: 4 });
        await home.use(Id.trapdoor.shut, 'Remove-room');
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await home.says('Room deleted!');
        expect(below('oubliette')).toBeUndefined();
        await time.advance(5);
        await home.use(Id.trapdoor.shut, 'Remove');
        await home.until(async () => (await home.box()).includes('Really remove it?'));
        await home.choose('No');
        expect(house().rooms.find(({ kind }) => kind === 'throne_room')!.pieces.trapdoor).toBe('oak_trapdoor');
    });
});
