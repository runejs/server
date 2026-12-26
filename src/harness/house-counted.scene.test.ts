import { writeFileSync } from 'fs';
import { join } from 'path';
import { gameId } from '@engine/config/item-keys';
import { type PlayerSave, loadPlayerSave, saveAlone, saveDirectory } from '@engine/world/actor/player/player-data';
import { Position } from '@engine/world/position';
import type { OwnedHouse, OwnedRoom } from '@plugins/skills/construction/owned-house';
import { rooms } from '@plugins/skills/construction/rooms';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';
import { clickInView } from './util/click-in-view';

/**
 * What a player could lose in a house, counted: the save is written in every tick of it all, and holds each thing once, wherever that lies just then, in the
 * pack, the bank, a case, a servant's hands, on a stand or in the prize chest. So the server may stop in any of these ticks. (Coins from one player's save
 * into another's: purses.test.ts, with each write failing.)
 */
describe('what is kept in a house, counted in every tick', () => {
    const ROBES = ['rs:initiate_sallet', 'rs:initiate_hauberk', 'rs:initiate_cuisse'];
    const ARMOUR = ['rs:mithril_full_helm', 'rs:mithril_platebody', 'rs:mithril_plateskirt'];
    const [COINS, OAK_PLANK] = ['rs:coins', 'rs:oak_plank'].map(key => gameId(key));
    const PRIZE = 200;
    const HAS = 1_000;
    /** Fewer once the stand is made of two. */
    let planks = 30;
    const COSTUMES = { x: -1, y: 1 };
    const HALL = { x: 0, y: 1 };
    /** Two bedrooms with a bed: a servant's is the second. */
    const BEDS = [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
    ];
    const Id = { caseOpen: 18779, stand: 15384, armour: 13491 };
    const Costumes = { widget: 467, initiate: 56 + 2 * 9 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;
    let ticks = 0;
    /** What was missing or doubled, and where the save would have put the player, where either was wrong. */
    const wrong: string[] = [];

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const returned = ({ kind, pieces }: OwnedRoom): string[] =>
        rooms.get(kind)!.spots.flatMap(({ key, pieces: all }) => all.find(piece => piece.key === pieces[key])?.returned ?? []);

    /** How many of an item a save has, wherever it lies. */
    const inSave = ({ inventory, bank, equipment, savedMetadata }: PlayerSave, key: string): number => {
        const id = gameId(key);
        const { rooms: all, servant, prize = 0 } = savedMetadata!.house as OwnedHouse;
        const lying = [...inventory, ...bank, ...equipment].reduce((sum, item) => sum + (item?.itemId === id ? item.amount : 0), 0);
        const inRooms = all
            .flatMap(room => [...Object.values(room.kept ?? {}).flatMap(lines => Object.values(lines).flat()), ...returned(room)])
            .filter(item => item === key).length;
        const carried = servant?.carrying?.item === key ? servant.carrying.amount : 0;
        return lying + inRooms + carried + (id === COINS ? prize : 0);
    };
    const expected = (): Record<string, number> => ({
        ...Object.fromEntries([...ROBES, ...ARMOUR].map(key => [key, 1])),
        'rs:oak_plank': planks,
        'rs:coins': HAS,
    });

    const count = (): void => {
        if (!home.self) {
            // Logged out
            return;
        }
        ticks++;
        expect(saveAlone(home.self)).toBe(true);
        const save = loadPlayerSave(home.self.username)!;
        const counted = Object.fromEntries(Object.keys(expected()).map(key => [key, inSave(save, key)]));
        if (JSON.stringify(counted) !== JSON.stringify(expected()) || save.position.x > 6000) {
            wrong.push(`${ticks}: ${JSON.stringify(counted)} at ${save.position.x},${save.position.y}`);
        }
    };
    const amount = async (many: number): Promise<void> => {
        await home.until(async () => (await player.keyEvent('0', false)).prompt !== null);
        await player.say(String(many));
        await time.advance(1);
    };
    const cook = async () => (await player.look(15)).entities.find(({ type, name }) => type === 'npc' && name === 'Cook');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1920 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 60, smithing: 68 },
            inventory: [
                { itemId: COINS, amount: HAS },
                ...['rs:hammer', 'rs:saw', 'rs:oak_plank', 'rs:oak_plank', ...ROBES, ...ARMOUR].map(key => gameId(key)),
            ],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        home.self.bank.addStacking({ itemId: OAK_PLANK, amount: planks - 2 });
        home.self.savedMetadata.house = {
            town: 'rimmington',
            style: 'basic_wood',
            servant: { kind: 'cook', trips: 0 },
            rooms: [
                { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } },
                { kind: 'skill_hall', ...HALL, level: 0, turn: 0, pieces: {} },
                { kind: 'costume_room', ...COSTUMES, level: 0, turn: 0, pieces: { armour_case: 'oak_armour_case' } },
                ...BEDS.map(at => ({ kind: 'bedroom', ...at, level: 0, turn: 0, pieces: { bed: 'wooden_bed' } })),
                { kind: 'games_room', x: 0, y: 2, level: 0, turn: 0, pieces: { storage: 'oak_prize_chest' } },
            ],
        } satisfies OwnedHouse;
        const advance = time.advance.bind(time);
        jest.spyOn(time, 'advance').mockImplementation(async (many = 1) => {
            const seen: Observation[] = [];
            for (let tick = 0; tick < many; tick++) {
                seen.push(...(await advance(1)).observations);
                count();
            }
            return { tick: time.tick, observations: seen };
        });
        await home.goHome(true);
    }, 240_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    afterEach(() => {
        expect(wrong).toEqual([]);
        expect(ticks).toBeGreaterThan(0);
    });

    it('a set put away, taken out, and put away again', async () => {
        await home.standIn(COSTUMES, { x: 3, y: 5 });
        const [shut] = await home.see(Id.caseOpen - 1);
        await clickInView(player, time, shut.ref, 'Open');
        await home.until(async () => (await home.see(Id.caseOpen)).length === 1);
        await home.use(Id.caseOpen, 'Search');
        await home.until(async () => (await home.screen()) === Costumes.widget);
        await time.advance(1);
        // The list stays open over the room, and its line is pressed again and again
        await player.scroll(`widget:${(Costumes.widget << 16) | Costumes.initiate}`);
        for (const inThePack of [0, 1, 0]) {
            await home.press(Costumes.widget, Costumes.initiate);
            expect(ROBES.map(key => home.held(key))).toEqual(ROBES.map(() => inThePack));
        }
        home.self.interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it('armour set up on its stand with two planks of oak, and taken off it', async () => {
        await home.standIn(HALL, { x: 6, y: 2 });
        await home.use(Id.stand, 'Build');
        await home.pick(394, 0);
        // The stand is made of them, in the click's own tick
        planks -= 2;
        await time.advance(4);
        expect(ARMOUR.map(key => home.held(key))).toEqual([0, 0, 0]);
        await home.use(Id.armour, 'Remove');
        await home.choose('Yes');
        await time.advance(2);
        expect(ARMOUR.map(key => home.held(key))).toEqual([1, 1, 1]);
    });

    it('planks a servant fetches, and is still carrying as their employer goes', async () => {
        await home.goHome();
        await home.standIn(BEDS[1], { x: 4, y: 5 });
        const send = async (...choices: string[]): Promise<void> => {
            await clickInView(player, time, (await cook())!.ref, 'Talk-to');
            await talkThrough(player, time, choices, 40);
            await amount(10);
            await talkThrough(player, time, [], 6);
            expect(house().servant!.carrying).toEqual({ item: 'rs:oak_plank', amount: 10 });
        };
        await send('Go to the bank...', 'Bring something from the bank', 'Oak planks');
        await time.advance(28);
        await talkThrough(player, time, [], 10);
        expect(home.held(OAK_PLANK)).toBe(10);
        await time.advance(2);
        // She offers what she did last first
        await send('Bring oak plank from the bank');
        home.self.teleport(new Position(2953, 3224, 0));
        await time.advance(3);
        expect([house().servant!.carrying, home.self.bank.amount(OAK_PLANK)]).toEqual([undefined, planks - 10]);
    });

    it("the owner's own coins in the prize chest, and what is in there without a chest", async () => {
        await home.goHome(true);
        await home.standIn({ x: 0, y: 2 }, { x: 4, y: 4 });
        const chest = rooms.get('games_room')!.spots.find(({ key }) => key === 'storage')!.pieces[0].objects[0];
        await home.use(chest, 'Open');
        await home.choose('Click here to continue');
        await home.choose('Yes');
        await amount(PRIZE);
        await time.advance(3);
        expect([house().prize, home.held(COINS)]).toEqual([PRIZE, HAS - PRIZE]);
        await home.until(async () => (await home.see(chest)).length === 1);
        await home.use(chest, 'Remove');
        await home.choose('Yes');
        await time.advance(3);
        expect(house().rooms.at(-1)!.pieces).toEqual({});
        expect(house().prize).toBe(PRIZE);
    });

    it('a server that stops with the player at home: they come out before the portal, with none of the house on them, and all of it at home', async () => {
        await home.goHome();
        home.self.giveItem('rs:boxing_gloves');
        await time.advance(1);
        const { username } = home.self;
        const asItStopped = JSON.stringify(loadPlayerSave(username));
        expect(asItStopped).toContain('rs:boxing_gloves');
        // A log out writes a save of its own, which a server that stops does not
        const logout = home.self.logout.bind(home.self);
        jest.spyOn(home.self, 'logout').mockImplementation(() => {
            logout();
            writeFileSync(join(saveDirectory(), `${username}.json`), asItStopped);
        });
        await scene.relog(time);
        await time.advance(2);
        expect([home.self.position.x, home.self.position.y]).toEqual([2953, 3224]);
        expect(home.held('rs:boxing_gloves')).toBe(0);
        expect(house().rooms.find(({ kind }) => kind === 'costume_room')!.kept).toEqual({ armour_case: { initiate: ROBES } });
    });
});
