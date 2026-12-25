import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';
import { clickInView } from './util/click-in-view';
import { standBeside } from './util/stand-beside';

/** A servant through the client: hired in Ardougne, sent to the bank and the sawmill, paid, and nothing lost with a trip cut short. */
describe('a servant', () => {
    const [COINS, OAK_PLANK, OAK_LOGS] = ['rs:coins', 'rs:oak_plank', 'rs:oak_logs'].map(key => gameId(key));
    const GUILD = { x: 2669, y: 3330 };
    const TRIP = 28;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const banked = (id: number): number => home.self.bank.amount(id);
    const cook = async () => (await player.look(15)).entities.find(({ type, name }) => type === 'npc' && name === 'Cook');
    const talk = async (choices: string[], ticks = 30): Promise<string> => {
        await clickInView(player, time, (await cook())!.ref, 'Talk-to');
        return talkThrough(player, time, choices, ticks);
    };
    /** Types a number into "Enter amount:" once it is asked for. */
    const amount = async (count: number): Promise<void> => {
        await home.until(async () => (await player.keyEvent('0', false)).prompt !== null);
        await player.say(String(count));
        await time.advance(1);
    };
    /** The servants' is the second, with a wall towards the first. */
    const HERS = { x: 1, y: 1 };
    const bedroom = (x: number) => ({ kind: 'bedroom', x, y: 1, turn: 0, pieces: { bed: 'wooden_bed' } });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1917 });
        scene.placePlayer({
            at: GUILD,
            skills: { construction: 35 },
            inventory: [{ itemId: COINS, amount: 20_000 }, OAK_LOGS, OAK_LOGS],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([bedroom(0), bedroom(1)]);
        home.self.bank.addStacking({ itemId: OAK_PLANK, amount: 30 });
        home.self.teleport(new Position(GUILD.x, GUILD.y, 0));
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is hired in the guild for her wages, and is not to be seen there after', async () => {
        const seen = (await cook())!;
        const npc = scene.world.findNearbyNpcs(home.self.position, 15).find(({ worldIndex }) => worldIndex === seen.index)!;
        await standBeside(scene, time, npc);
        const said = await talk(["You're hired!"]);
        expect(said).toContain('I can start work immediately.');
        expect(home.held(COINS)).toBe(17_000);
        expect(house().servant).toEqual({ kind: 'cook', trips: 0 });
        await time.advance(2);
        expect(await cook()).toBeUndefined();
    });

    it('brings from the bank what is asked for, as much as she can carry, after her time', async () => {
        await home.goHome();
        await home.standIn(HERS, { x: 4, y: 5 });
        await talk(['Go to the bank...', 'Bring something from the bank', 'Oak planks'], 40);
        await amount(20);
        await talkThrough(player, time, [], 6);
        expect(house().servant!.carrying).toEqual({ item: 'rs:oak_plank', amount: 16 });
        expect(banked(OAK_PLANK)).toBe(14);
        expect(await cook()).toBeUndefined();
        await time.advance(TRIP);
        await talkThrough(player, time, [], 10);
        expect(home.held(OAK_PLANK)).toBe(16);
        expect(house().servant).toMatchObject({ trips: 1 });
        expect(house().servant!.carrying).toBeUndefined();
    });

    it('takes logs to the sawmill for its fee; what she carries is in the bank when its owner leaves', async () => {
        await player.click(`item:${home.self.inventory.findIndex(OAK_LOGS)}`, 'Use');
        const { ref } = (await cook())!;
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
        await home.choose('Click here to continue');
        await home.choose('Sawmill');
        await amount(2);
        await talkThrough(player, time, ['Yes'], 40);
        expect(home.held(OAK_LOGS)).toBe(0);
        expect(home.held(COINS)).toBe(16_500);
        expect(house().servant!.carrying).toEqual({ item: 'rs:oak_plank', amount: 2 });
        const before = banked(OAK_PLANK);
        home.self.teleport(new Position(2953, 3224, 0));
        await time.advance(3);
        expect(banked(OAK_PLANK)).toBe(before + 2);
        expect(house().servant!.carrying).toBeUndefined();
    });

    it('works on only once she is paid', async () => {
        house().servant!.trips = 8;
        await home.goHome();
        await home.standIn(HERS, { x: 4, y: 5 });
        const said = await talk(["Okay, here's 3,000 coins."], 40);
        expect(said).toContain('My fee is 3000 coins.');
        expect(home.held(COINS)).toBe(13_500);
        expect(house().servant!.trips).toBe(0);
    });
});
