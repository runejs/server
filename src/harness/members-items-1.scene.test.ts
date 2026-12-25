import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** Members' items whose option nothing answered, through the client. */
describe("members' items", () => {
    const HERE = new Position(3222, 3222, 0);
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: string[] = [];
    let spy: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const carry = async (...keys: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await time.advance(2);
        said = [];
    };
    const use = async (key: string, option: string, ticks = 2) => {
        await carry(key);
        await player.click('item:0', option);
        await time.advance(ticks);
    };
    const flowersOn = ({ x, y }: Position) =>
        self()
            .instance.getTileModifications(new Position(x, y, 0))
            .mods.spawnedObjects.map(({ objectId }) => objectId);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103 });
        scene.placePlayer({ at: { x: HERE.x, y: HERE.y }, skills: { fishing: 40 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const { outgoingPackets } = self();
        const { chatboxMessage } = outgoingPackets;
        spy = jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(line => {
            said.push(line);
            chatboxMessage.call(outgoingPackets, line);
        });
    }, 180_000);

    afterAll(async () => {
        spy.mockRestore();
        await scene.destroy();
    });

    it('drinks and empties a fishing potion, and empties what is no drink', async () => {
        await use('rs:fishing_potion_3', 'Drink', 3);
        expect(self().skills.fishing.level).toBe(43);
        expect(held()).toEqual([gameId('rs:fishing_potion_2')]);
        for (const key of [
            'rs:fishing_potion_3',
            'rs:weapon_poison',
            'rs:olive_oil_3',
            'rs:plant_cure',
            'rs:unfinished_potion',
            'rs:serum_207_4',
        ]) {
            await use(key, 'Empty');
            expect([key, held(), said]).toEqual([key, [gameId('rs:vial')], ['You empty the contents of the vial on the floor.']]);
        }
        await use('rs:bucket_of_slime', 'Empty');
        expect([held(), said]).toEqual([[gameId('rs:bucket')], ['You empty the contents of the bucket on the floor.']]);
    });

    it('pulls the legs off a toad, will not drink blamish oil, and has nothing to bail', async () => {
        await use('rs:swamp_toad', 'Remove-legs');
        expect(held()).toEqual([gameId('rs:toads_legs')]);
        expect(said).toEqual(['You pull the legs off the toad.', "Poor toad. At least they'll grow back."]);
        await use('rs:blamish_oil', 'Drink', 0);
        expect(await talkThrough(player, time)).toContain("You know... I'd really rather not.");
        expect(held()).toEqual([gameId('rs:blamish_oil')]);
        await use('rs:bailing_bucket', 'Bail-with');
        expect(said).toEqual(["You don't really need to bail yet."]);
    });

    it('reads the recipe, and the abyssal book from cover to cover and back', async () => {
        await use('rs:scrumpled_paper', 'Read', 0);
        expect(await talkThrough(player, time)).toContain('make your delicious Ugthanki Kebab.');
        await use('rs:abyssal_book', 'Read');
        const page = async () => ((await player.interfaces()).widgets.screen ?? []).filter(({ visible }) => visible);
        const text = async () => (await page()).map(widget => widget.text ?? '').join(' ');
        const turn = async (child: number) => {
            await player.click((await page()).find(({ index }) => index === child)!.ref);
            await time.advance(2);
        };
        expect(await text()).toContain('Abyssal Research Notes');
        // Forward until the last page, whose arrow is hidden; the client still lists it, in its hidden layer
        let turns = 0;
        for (; turns < 40 && !(await text()).includes('Strength Through Chaos!'); turns++) {
            await turn(66);
        }
        expect(turns).toBeGreaterThan(5);
        await turn(64);
        expect(await text()).not.toContain('Strength Through Chaos!');
    });

    it('grows flowers from a mithril seed, steps off them, and picks them or leaves them', async () => {
        const { randomBetween } = jest.requireActual<typeof rng>('@engine/util/rng');
        const kind = jest.spyOn(rng, 'randomBetween').mockImplementation((low, high) => (high === 1001 ? 1001 : randomBetween(low, high)));
        self().teleport(HERE);
        await carry();
        self().giveItem({ itemId: gameId('rs:mithril_seeds'), amount: 2 });
        await time.advance(1);
        await player.click('item:0', 'Plant');
        expect(await talkThrough(player, time, ['Pick the flowers.'])).toContain('Leave the flowers.');
        expect(said).toEqual(['You open the small mithril case.', 'You drop a seed by your feet.']);
        expect([self().position.x, self().position.y]).toEqual([HERE.x - 1, HERE.y]);
        // The last of the 1,001: white
        expect(held()).toEqual([gameId('rs:mithril_seeds'), gameId('rs:flowers:2474')]);
        expect(flowersOn(HERE)).toEqual([]);

        const next = self().position.copy();
        await player.click('item:0', 'Plant');
        await talkThrough(player, time, ['Leave the flowers.']);
        expect(held()).toEqual([gameId('rs:flowers:2474')]);
        expect(flowersOn(next)).toEqual([2987]);
        kind.mockRestore();
    });
});
