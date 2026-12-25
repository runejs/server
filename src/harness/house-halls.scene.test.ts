import { gameId } from '@engine/config/item-keys';
import { homeOf } from '@plugins/skills/construction/home';
import { GROUND_PLANE, type OwnedHouse } from '@plugins/skills/construction/owned-house';
import { setBuildingMode } from '@plugins/skills/construction/visits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';

/** A house's halls through the client: an upper floor built at the head of the stairs, up and down, and what is on show there and comes back. */
describe("a house's halls", () => {
    const HALL = { x: 0, y: 1 };
    const COINS = gameId('rs:coins');
    const ARMOUR = ['rs:mithril_full_helm', 'rs:mithril_platebody', 'rs:mithril_plateskirt'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1909 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 50, smithing: 68 },
            inventory: [
                { itemId: COINS, amount: 40_000 },
                gameId('rs:hammer'),
                gameId('rs:saw'),
                gameId('rs:oak_plank'),
                gameId('rs:oak_plank'),
                ...ARMOUR.map(key => gameId(key)),
            ],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle(
            [
                { kind: 'skill_hall', ...HALL, turn: 0, pieces: { stairs: 'oak_staircase' } },
                { kind: 'quest_hall', x: 1, y: 1, turn: 0, pieces: { guild_trophy: 'amulet_of_glory' } },
            ],
            true,
        );
        await home.standIn(HALL, { x: 3, y: 1 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a hall built at the head of stairs that lead nowhere, for what it costs, with the same stairs in it', async () => {
        expect(await home.see(15377, 15378, 15379)).not.toEqual([]);
        await home.use(13497, 'Climb-up');
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await home.choose('Quest hall');
        await time.advance(5);
        expect(home.held(COINS)).toBe(15_000);
        expect(house().rooms.at(-1)).toEqual({ kind: 'quest_hall', ...HALL, level: 1, turn: 0, pieces: { stairs: 'oak_staircase' } });
        expect(home.self.position.level).toBe(GROUND_PLANE);
    });

    it('is climbed up and down on the same tile', async () => {
        await home.use(13497, 'Climb-up');
        await home.until(() => home.self.position.level === GROUND_PLANE + 1);
        await time.advance(2);
        const { x, y } = home.self.position;
        expect(await home.see(13498)).toHaveLength(1);
        expect((await home.see(13497)).length).toBe(0);
        // The walls of the upper floor hold: nobody walks out of it
        await player.walkTo(GARDEN.x + 3, GARDEN.y + 6);
        await time.advance(8);
        expect(home.self.position.y).toBeGreaterThanOrEqual(GARDEN.y + 8);
        await home.use(13498, 'Climb-down');
        await home.until(() => home.self.position.level === GROUND_PLANE);
        await time.advance(2);
        expect(await home.see(13497)).toHaveLength(1);
        expect([x, y].every(Number.isInteger)).toBe(true);
    });

    it('does not lose its foot while there is a room on it', async () => {
        await home.standIn({ x: 0, y: 0 }, { x: 3, y: 6 });
        const door = (await home.see(15313, 15314)).find(({ at }) => at.y === GARDEN.y + 7)!;
        const { menu } = await player.menuFor(door.ref);
        await player.click(door.ref, menu.find(({ option }) => option === 'Build')!.option);
        await home.choose('Yes');
        await time.advance(3);
        expect(house().rooms).toHaveLength(4);
    });

    it('shows a set of armour, and gives it back when it is taken off the stand', async () => {
        await home.standIn(HALL, { x: 6, y: 2 });
        const smithing = home.self.skills.smithing.exp;
        await home.use(15384, 'Build');
        await home.pick(394, 0);
        await time.advance(4);
        expect(ARMOUR.map(key => home.held(key))).toEqual([0, 0, 0]);
        expect(home.self.skills.smithing.exp - smithing).toBe(25);
        await home.use(13491, 'Remove');
        await home.choose('Yes');
        await time.advance(2);
        expect(ARMOUR.map(key => home.held(key))).toEqual([1, 1, 1]);
        expect(home.held('rs:oak_plank')).toBe(0);
        expect(await home.see(15384)).toHaveLength(1);
    });

    it('takes the player away by the amulet of glory on the wall, which stays there', async () => {
        await home.standIn({ x: 1, y: 1 }, { x: 1, y: 5 });
        await home.use(13523, 'Rub');
        await home.choose('Draynor Village.');
        await home.until(() => home.self.position.x < 6000);
        expect([home.self.position.x, home.self.position.y]).toEqual([3105, 3251]);
        expect(house().rooms.find(({ kind, level }) => kind === 'quest_hall' && level === 0)!.pieces).toEqual({
            guild_trophy: 'amulet_of_glory',
        });
    });

    it('has its upper floor as it is lived in when seen from the garden, on the way in and once building is done', async () => {
        const upstairs = { kind: 'skill_hall', ...HALL, level: 1, turn: 0, pieces: { stairs: 'oak_staircase' } };
        const RUG_SPOTS = [15377, 15378, 15379];
        /** What the client has on the floor above, without a word to it about that floor: `placeSelfOn` alone, and back. */
        const above = async (): Promise<{ spots: number; steps: number }> => {
            const { outgoingPackets } = home.self;
            outgoingPackets.placeSelfOn(GROUND_PLANE + 1);
            await time.advance(1);
            const [spots, steps] = [await home.see(...RUG_SPOTS), await home.see(13498)];
            outgoingPackets.placeSelfOn(GROUND_PLANE);
            await time.advance(1);
            return { spots: spots.length, steps: steps.length };
        };
        const rooms = [{ kind: 'skill_hall', ...HALL, turn: 0, pieces: { stairs: 'oak_staircase' } }, upstairs];
        await home.settle(rooms);
        expect(home.self.position.level).toBe(GROUND_PLANE);
        expect(await above()).toEqual({ spots: 0, steps: 1 });
        // Not waited for: its picture stands until ticks have passed
        void setBuildingMode(home.self, homeOf(home.self)!, true);
        await time.advance(5);
        expect((await above()).spots).toBeGreaterThan(0);
        void setBuildingMode(home.self, homeOf(home.self)!, false);
        await time.advance(5);
        expect(await above()).toEqual({ spots: 0, steps: 1 });
    });
});
