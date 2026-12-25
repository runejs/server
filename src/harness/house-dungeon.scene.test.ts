import { gameId } from '@engine/config/item-keys';
import { GROUND_PLANE, type OwnedHouse, type OwnedRoom } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** The dungeon under a house through the client, as its owner builds it: down the trapdoor and the garden's entrance, a cage and who lives in it, and up again. */
describe('the dungeon under a house', () => {
    const THRONE = { x: 0, y: 1 };
    const BELOW = { ...THRONE, level: -1 };
    const ENTRANCE = { x: 1, y: 0 };
    const COINS = gameId('rs:coins');
    const Screen = { pieces: 396, fewPieces: 394, rooms: 402 };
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
    /** Takes the piece at this place of the menu that comes up. */
    const take = async (menu: number, pictures: number, place: number): Promise<void> => {
        await home.until(async () => (await home.screen()) === menu);
        const shown = (await player.interfaces()).widgets.screen!.find(({ id }) => id === ((menu << 16) | pictures))!;
        await player.click(shown.items!.find(({ slot }) => slot === place)!.ref, 'Build');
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
        await time.advance(2);
        await home.use(Id.trapdoor.open, 'Close');
        await time.advance(2);
        expect(await home.see(Id.trapdoor.shut)).toHaveLength(1);
        await home.use(Id.trapdoor.shut, 'Open');
        await time.advance(2);
        await home.use(Id.trapdoor.open, 'Go-down');
        await home.until(async () => (await home.chat()).join(' ').includes('Do you want to build an oubliette below the throne room?'));
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await time.advance(5);
        expect(below('oubliette')).toMatchObject({ ...BELOW, turn: 0, pieces: {} });
        expect(home.held(COINS)).toBe(850_000);
        expect(plane()).toBe(GROUND_PLANE);
    });

    it('is gone down into on the same tile', async () => {
        await home.use(Id.trapdoor.shut, 'Open');
        await time.advance(2);
        await home.use(Id.trapdoor.open, 'Go-down');
        const { x, y } = home.self.position;
        await home.until(() => plane() === GROUND_PLANE - 1);
        await time.advance(2);
        expect(Math.abs(home.self.position.x - x) + Math.abs(home.self.position.y - y)).toBeLessThanOrEqual(1);
        expect(await home.see(Id.floor)).not.toEqual([]);
    });

    it('has nothing put in the cage before there is a cage, and then through its bars, and out again', async () => {
        await home.use(Id.floor, 'Build');
        await take(Screen.pieces, 132, 6);
        await home.until(async () => (await home.chat()).includes('You must build a cage before you build that.'));
        await home.choose('Click here to continue');
        await home.use(Id.cage.place, 'Build');
        await take(Screen.pieces, 132, 0);
        expect(below('oubliette').pieces).toEqual({ prison: 'oak_cage' });
        await home.use(Id.cage.bars, 'Build-in');
        await take(Screen.pieces, 132, 6);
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
        await home.use(Id.ladder.place, 'Build');
        await take(Screen.fewPieces, 106, 0);
        expect(below('oubliette').pieces.ladder).toBe('oak_ladder');
        await home.use(Id.ladder.oak, 'Climb');
        await home.until(() => plane() === GROUND_PLANE);
        await time.advance(2);
        expect(await home.see(Id.trapdoor.open)).toHaveLength(1);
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
        await home.use(Id.doorway, 'Build');
        await home.until(async () => (await home.screen()) === Screen.rooms);
        await home.press(Screen.rooms, CORRIDOR_BUTTON);
        await home.choose('Build');
        await time.advance(5);
        expect(below('corridor')).toBeDefined();
        expect(home.held(COINS)).toBe(685_000);
    });
});
