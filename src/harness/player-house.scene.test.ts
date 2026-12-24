import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { SentToPlayer } from './util/sent';
import { standBeside } from './util/stand-beside';

/**
 * A house of one's own through the client: from the agent who sells it to a furnished parlour, over a logout. What a player paid for is there and what
 * they built with is gone, whatever happens in between.
 */
describe("a player's own house", () => {
    const COINS = gameId('rs:coins');
    const PLANK = gameId('rs:plank');
    const NAILS = gameId('rs:bronze_nails');
    const PORTAL = 15478;
    const FRONT = new Position(2953, 3224, 0);
    /** The house's own tiles: the garden's corner on the plot, and the parlour's north of it. */
    const GARDEN = { x: 6448, y: 6448 };
    const ARRIVAL = { x: GARDEN.x + 3, y: GARDEN.y + 5 };
    const Screen = { loading: 399, pieces: 396, fewPieces: 394, rooms: 402, options: 398 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const house = (): OwnedHouse => self().savedMetadata.house;
    const held = (id: number): number => self().inventory.amount(id);
    const xp = (skill: SkillName): number => self().skills.get(skill).exp;
    const chat = async (): Promise<string[]> => (await player.look(0)).chat.map(({ text }) => text);
    const screen = async (): Promise<number | null> => (await player.look(0)).interfaces.screen;
    const at = (): { x: number; y: number } => ({ x: self().position.x, y: self().position.y });
    const objects = async (...ids: number[]): Promise<EntityView[]> =>
        (await player.look(15)).entities.filter(({ type, id }) => type === 'object' && ids.includes(id!));
    const give = (key: string, amount = 1): void => void self().inventory.add({ itemId: gameId(key), amount });

    const choose = async (option: string, ticks = 6): Promise<void> => {
        for (let tick = 0; tick < ticks; tick++) {
            await time.advance(1);
            const { widgets } = await player.interfaces();
            const line = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].find(({ visible, text }) => visible && text === option);
            if (line) {
                await player.click(line.ref);
                await time.advance(1);
                return;
            }
        }
        throw new Error(`Nobody offers "${option}"`);
    };
    const use = async (id: number, option: string, where?: (entity: EntityView) => boolean): Promise<void> => {
        const target = (await objects(id)).find(where ?? (() => true));
        if (!target) {
            throw new Error(`No object ${id} in sight`);
        }
        await clickInView(player, time, target.ref, option);
    };
    const until = async (done: () => boolean | Promise<boolean>, ticks = 20): Promise<void> => {
        for (let tick = 0; tick < ticks; tick++) {
            if (await done()) {
                return;
            }
            await time.advance(1);
        }
        throw new Error('It did not come to that');
    };
    const enter = async (option: string): Promise<void> => {
        self().teleport(FRONT.copy());
        await time.advance(3);
        await use(PORTAL, 'Enter');
        await choose(option);
    };
    /** Chooses the picture on this place of the menu that is open. */
    const pick = async (menu: number, pictures: number, place: number): Promise<void> => {
        const shown = (await player.interfaces()).widgets.screen!.find(({ id }) => id === ((menu << 16) | pictures))!;
        await player.click(shown.items!.find(({ slot }) => slot === place)!.ref, 'Build');
    };
    const texts = async (): Promise<string[]> => (await player.interfaces()).widgets.screen!.flatMap(({ text }) => text ?? []);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1906 });
        scene.placePlayer({
            at: { x: 2954, y: 3225 },
            inventory: [
                { itemId: COINS, amount: 3500 },
                gameId('rs:hammer'),
                gameId('rs:saw'),
                { itemId: NAILS, amount: 40 },
                PLANK,
                PLANK,
                PLANK,
            ],
        });
        ({ player, time } = await scene.begin());
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is nobody's until it is bought: the portal says so", async () => {
        await enter('Go to your house');
        await time.advance(2);
        expect(await chat()).toContain("You don't have a house, talk to an estate agent to purchase a house.");
        expect(at()).toEqual({ x: FRONT.x, y: FRONT.y });
    });

    it('is sold in Varrock for a thousand coins, with a book about it', async () => {
        self().teleport(new Position(3240, 3474, 0));
        await time.advance(3);
        const agent = scene.world.findNpcsByKey('rs:estate_agent').find(({ position }) => position.distanceBetween(self().position) < 8)!;
        await standBeside(scene, time, agent);
        const seen = (await player.look(5)).entities.find(({ type, index }) => type === 'npc' && index === agent.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, ['How can I get a house?', 'Yes please!']);
        expect(said).toContain(
            'Thank you. Go through the Rimmington house portal and you will find your house ready for you to start building in it.',
        );
        expect(held(COINS)).toBe(2500);
        expect(held(gameId('rs:construction_guide'))).toBe(1);
        expect(house().rooms.map(({ kind }) => kind)).toEqual(['garden', 'parlour']);
    });

    it('is entered in building mode by the portal, behind the loading picture, with the hotspots to be seen', async () => {
        sent.minimap.length = 0;
        await enter('Go to your house (building mode)');
        await until(() => at().x > 6000);
        expect(at()).toEqual(ARRIVAL);
        await until(async () => (await screen()) === null);
        expect(sent.sounds.at(-1)?.id).toBe(984);
        expect(sent.jingles.at(-1)?.id).toBe(20);
        expect(sent.minimap.map(({ state }) => state)).toEqual([2, 0]);
        await time.advance(2);
        expect(await objects(15410, 15411, 15412, 15418)).toHaveLength(4);
        expect(await objects(13405)).toHaveLength(1);
        expect(await objects(13830)).toEqual([]);
    });

    it('has a chair built from the menu: the wood and the nails gone, the experience and the chair there', async () => {
        await use(15411, 'Build');
        await until(async () => (await screen()) === Screen.pieces);
        const shown = await texts();
        expect(shown).toEqual(
            expect.arrayContaining(['Crude wooden chair', 'Plank: 2', 'Nails: 2', 'Level 1', 'Mahogany armchair', 'Level 50']),
        );
        const [planks, nails] = [held(PLANK), held(NAILS)];
        const place = self().inventory;
        await pick(Screen.pieces, 132, 0);
        await until(() => xp('construction') > 0, 60);
        expect(xp('construction')).toBe(58);
        expect(place.amount(PLANK)).toBe(planks - 2);
        const said = await chat();
        const count = (line: string): number => said.filter(text => text === line).length;
        expect(count('You use a nail.')).toBe(2);
        expect(held(NAILS)).toBe(nails - 2 - count('You accidently bend a nail.'));
        await time.advance(2);
        expect(await objects(13581)).toHaveLength(1);
        expect(await objects(15411)).toEqual([]);
        expect(house().rooms[1].pieces).toEqual({ chair_2: 'crude_wooden_chair' });
    });

    it('refuses what the player has not learnt, or has nothing to make of, and takes nothing', async () => {
        const before = self().inventory.items.map(item => item && { ...item });
        await use(15410, 'Build');
        await until(async () => (await screen()) === Screen.pieces);
        // The second row's picture is the third place
        await pick(Screen.pieces, 132, 2);
        await time.advance(3);
        expect(await chat()).toContain('You need to have a Construction level of 8 to build that.');
        await use(15410, 'Build');
        await until(async () => (await screen()) === Screen.pieces);
        await pick(Screen.pieces, 132, 0);
        await time.advance(3);
        expect(await chat()).toContain("You don't have the right materials.");
        expect(self().inventory.items).toEqual(before);
        expect(house().rooms[1].pieces).toEqual({ chair_2: 'crude_wooden_chair' });
    });

    it('has a rug of sixteen parts and curtains at eight windows, each built as one', async () => {
        self().skills.setLevel('construction', 20);
        give('rs:bolt_of_cloth', 1);
        for (let more = 0; more < 6; more++) {
            give('rs:bolt_of_cloth');
        }
        for (let more = 0; more < 3; more++) {
            give('rs:oak_plank');
        }
        await use(15413, 'Build');
        await until(async () => (await screen()) === Screen.fewPieces);
        expect(await texts()).toEqual(expect.arrayContaining(['Brown rug', 'Bolt of cloth: 4', 'Level 65']));
        await pick(Screen.fewPieces, 106, 1);
        await time.advance(3);
        expect(await objects(13591, 13592, 13593)).toHaveLength(16);
        expect(held(gameId('rs:bolt_of_cloth'))).toBe(3);
        await use(15419, 'Build');
        await until(async () => (await screen()) === Screen.fewPieces);
        await pick(Screen.fewPieces, 106, 1);
        await time.advance(3);
        expect(await objects(13604)).toHaveLength(8);
        expect([held(gameId('rs:bolt_of_cloth')), held(gameId('rs:oak_plank'))]).toEqual([0, 0]);
    });

    it('has the chair taken out again, for nothing, and asks first', async () => {
        await use(13581, 'Remove');
        await choose('No');
        await time.advance(2);
        expect(await objects(13581)).toHaveLength(1);
        await use(13581, 'Remove');
        await choose('Yes');
        await time.advance(2);
        expect(await objects(13581)).toEqual([]);
        expect(await objects(15411)).toHaveLength(1);
        expect(house().rooms[1].pieces).toEqual({ rug: 'rug', curtains: 'curtains' });
    });

    it('keeps its last portal', async () => {
        await use(13405, 'Remove');
        await time.advance(3);
        expect(await chat()).toContain('You need at least one portal, how else would you leave your house?');
        expect(house().rooms[0].pieces.centrepiece).toBe('exit_portal');
    });

    it('has a room built on through a doorway, turned as wished, and taken away again', async () => {
        const west = (side: EntityView): boolean => side.at.x === GARDEN.x && side.at.y < GARDEN.y + 8;
        await use(15313, 'Build', west);
        await until(async () => (await screen()) === Screen.rooms);
        await player.click(`widget:${(Screen.rooms << 16) | 160}`);
        await choose('Rotate clockwise');
        const outline = await objects(15418);
        expect(outline).toHaveLength(2);
        await choose('Build');
        await time.advance(4);
        expect(held(COINS)).toBe(1500);
        expect(house().rooms).toHaveLength(3);
        expect(house().rooms[2]).toMatchObject({ kind: 'parlour', x: -1, y: 0, pieces: {} });
        expect(await objects(15418)).toHaveLength(2);
        // What was built before is still there
        expect(await objects(13604)).toHaveLength(8);

        await use(15313, 'Build', west);
        await choose('Yes');
        await time.advance(4);
        expect(house().rooms).toHaveLength(2);
        expect(held(COINS)).toBe(1500);
        expect(await objects(15418)).toHaveLength(1);
    });

    it('lets nothing be dropped while building', async () => {
        const slot = self().inventory.findIndex(gameId('rs:saw'));
        await player.click(`item:${slot}`, 'Drop');
        await time.advance(2);
        expect(await chat()).toContain("You can't drop items in building mode.");
        expect(held(gameId('rs:saw'))).toBe(1);
    });

    it('is lived in out of building mode: no hotspots, and doors that open between the garden and the parlour', async () => {
        await player.openTab(11);
        await time.advance(1);
        await player.click(`widget:${(261 << 16) | 5}`);
        await time.advance(1);
        const tab = (await player.interfaces()).widgets.tabArea ?? [];
        expect(tab.filter(({ visible, text }) => visible && text).map(({ text }) => text)).toContain('Number Of Rooms: 2');
        await player.click(`widget:${(Screen.options << 16) | 1}`);
        await time.advance(5);
        expect(await chat()).toContain('Building mode is now off.');
        expect(at()).toEqual(ARRIVAL);
        expect(await objects(15410, 15411, 15412, 15313, 15314, 15361)).toEqual([]);
        expect(await objects(13591, 13592, 13593)).toHaveLength(16);
        const south = ({ at: tile }: EntityView): boolean => tile.y === GARDEN.y + 8;
        expect((await objects(13100, 13101)).filter(south)).toHaveLength(2);

        await use(13100, 'Open', south);
        await until(async () => (await objects(13102, 13103)).length === 2);
        const inside = { x: GARDEN.x + 3, y: GARDEN.y + 10 };
        await player.walkTo(inside.x, inside.y);
        await time.advance(8);
        expect(at()).toEqual(inside);
    });

    it('warns before building mode destroys what lies on the floor', async () => {
        await player.click(`item:${self().inventory.findIndex(PLANK)}`, 'Drop');
        await time.advance(2);
        expect((await player.look(3)).groundItems.map(({ id }) => id)).toContain(PLANK);
        await player.openTab(11);
        await time.advance(1);
        await player.click(`widget:${(261 << 16) | 5}`);
        await time.advance(1);
        await player.click(`widget:${(Screen.options << 16) | 14}`);
        await choose('No');
        await time.advance(2);
        expect((await player.look(3)).groundItems.map(({ id }) => id)).toContain(PLANK);
        await player.openTab(11);
        await time.advance(1);
        await player.click(`widget:${(261 << 16) | 5}`);
        await time.advance(1);
        await player.click(`widget:${(Screen.options << 16) | 14}`);
        await choose('Yes');
        await time.advance(4);
        expect(await chat()).toContain('Building mode is now on.');
        expect((await player.look(10)).groundItems).toEqual([]);
        expect(await objects(15410)).toHaveLength(1);
    });

    it('puts who logs out in it outside the portal, and has all of it when they come back', async () => {
        const kept = JSON.parse(JSON.stringify(house()));
        await scene.relog(time);
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(2);
        expect(at()).toEqual({ x: FRONT.x, y: FRONT.y });
        expect(house()).toEqual(kept);
        expect(held(COINS)).toBe(1500);
        await enter('Go to your house');
        await until(() => at().x > 6000);
        await time.advance(4);
        expect(await objects(13604)).toHaveLength(8);
        expect(await objects(13591, 13592, 13593)).toHaveLength(16);
    });

    it('is left by its own portal, to where they went in', async () => {
        sent.sounds.length = 0;
        await use(13405, 'Enter');
        await until(() => at().x < 6000);
        expect(at()).toEqual({ x: FRONT.x, y: FRONT.y });
        expect(sent.sounds.map(({ id }) => id)).toContain(984);
        expect(self().arena).toBeNull();
        await time.advance(2);
        expect(await objects(PORTAL)).toHaveLength(1);
    });
});
