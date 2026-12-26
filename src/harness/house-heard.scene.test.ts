import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { isFree } from '@plugins/combat/core/squares';
import { setMode } from '@plugins/skills/construction/dungeon';
import { WORDS } from '@plugins/skills/construction/hangman';
import { homeOf } from '@plugins/skills/construction/home';
import { piecesOf } from '@plugins/skills/construction/rooms';
import { visit } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';
import { clickInView } from './util/click-in-view';
import { type Line, countedFromFirst, writesDown } from './util/listen';

/**
 * A house as its owner's client hears it, tick by tick beside OSRS's recordings of the same (plans/server/review/house-sounds.md, HS-1 to HS-20): the lists are
 * the recordings', a sound placed on a tile with an @, a delay after a colon.
 */
describe('a house, heard', () => {
    const ROOM = { x: 0, y: 1 };
    const SECOND = 'harness2';
    const HAND = equipmentIndex('main_hand');
    const QUIVER = equipmentIndex('quiver');
    const Tab = { ATTACK: 0, INVENTORY: 3 };
    const BOARD = 393;
    const GUESS = 27;
    const FIGURE = 'Hangman game';
    const LECTERN = { screen: 400, sapphire: 11 };
    const BEAM = { middle: 13142, ends: [13143, 13144] };
    const PUGEL = 'rs:pugel';

    let scene: Scene;
    let player: PlayerChannel;
    let friend: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;
    let other: AtHome;

    const settle = async (kind: string, pieces: Record<string, string>, more: Parameters<AtHome['settle']>[0] = []): Promise<void> => {
        home.self.inventory.clear();
        await home.settle([{ kind, ...ROOM, turn: 0, pieces }, ...more]);
        await home.standIn(ROOM, { x: 3, y: 4 });
        setHitpoints(home.self, maxHitpointsOf(home.self));
        await player.openTab(Tab.INVENTORY);
        await time.advance(1);
    };
    /** Into the pack, and seen there. */
    const give = async (...keys: string[]): Promise<void> => {
        keys.forEach(key => void home.self.giveItem(key));
        await time.advance(1);
    };
    const wear = (slot: number, key: string, amount = 1): void => {
        home.self.equipment.set(slot, { itemId: gameId(key), amount });
        home.self.equipmentChanged();
    };
    const npc = async (name: string): Promise<EntityView | undefined> =>
        (await player.look(15)).entities.find(({ type, name: called }) => type === 'npc' && called === name);
    const says = (line: string, ticks = 10): Promise<void> => home.until(async () => (await home.chat()).includes(line), ticks);
    /** All the client is told while this lasts, and in the tick after it. */
    const hears = (during: () => Promise<unknown>): Promise<Line[]> => writesDown(time, () => during().then(() => time.advance(1)));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 9300 });
        const skills = {
            attack: 60,
            strength: 60,
            defence: 99,
            hitpoints: 99,
            ranged: 80,
            prayer: 40,
            magic: 60,
            construction: 60,
            thieving: 99,
            fletching: 99,
        };
        scene.placePlayer({ at: { x: 2953, y: 3224 }, skills, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({ at: { x: 2954, y: 3224 }, skills });
        const begun = await scene.begin();
        ({ player, time } = begun);
        friend = begun.second!;
        home = new AtHome(scene, player, time);
        other = new AtHome(scene, friend, time, SECOND);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lights an incense burner (HS-1), and offers bones (HS-4)', async () => {
        await settle('chapel', { altar: 'oak_altar', lamps: 'incense_burners', icon: 'saradomin_symbol' });
        const [{ objects: burner }] = piecesOf('chapel', 'lamps').filter(({ key }) => key === 'incense_burners');
        const [{ objects: altar }] = piecesOf('chapel', 'altar').filter(({ key }) => key === 'oak_altar');
        await give('rs:tinderbox', 'rs:marrentill', 'rs:bones', 'rs:bones');
        const lit = await hears(async () => {
            await home.use((await home.see(...burner))[0].id!, 'Light');
            await time.advance(6);
        });
        expect(countedFromFirst(lit, ['moves 3687', '2066'])).toEqual([
            [0, '2066'],
            [0, 'moves 3687'],
        ]);
        const offered = await hears(async () => home.useOn('rs:bones', (await home.see(...altar))[0].id!, 6));
        expect(countedFromFirst(offered, ['moves 3705', 'moves 896', '958']).slice(0, 2)).toEqual([
            [0, '958'],
            [0, 'moves 3705'],
        ]);
    }, 300_000);

    it('takes from the larder (HS-2), boils a kettle (HS-18) and fills a glass (HS-19)', async () => {
        await settle('kitchen', { sink: 'sink', stove: 'steel_range', larder: 'teak_larder', barrel: 'beer_barrel' });
        expect(countedFromFirst(await hears(() => home.use(13567, 'Search').then(() => time.advance(3))), ['2581', 'moves 3659'])).toEqual(
            [],
        );
        expect(countedFromFirst(await hears(() => home.choose('Tea Leaves')), ['2581', 'moves 3659'])).toEqual([
            [0, '2581'],
            [0, 'moves 3659'],
        ]);
        await give('rs:kettle');
        await home.useOn('rs:kettle', 13563);
        const boils = await hears(async () => {
            await home.useOn('rs:full_kettle', 13539);
            await says('The kettle boils.', 25);
        });
        expect(countedFromFirst(boils, ['935'])).toEqual([[0, '935']]);
        await give('rs:beer_glass:7742');
        const [{ objects: barrel }] = piecesOf('kitchen', 'barrel').filter(({ key }) => key === 'beer_barrel');
        const filled = await hears(() => home.useOn('rs:beer_glass:7742', barrel[0], 8));
        expect(countedFromFirst(filled, ['2609', 'moves 3660', 'moves 3661'])).toEqual([
            [0, '2609'],
            [0, 'moves 3660'],
            [2, 'moves 3661'],
        ]);
    }, 400_000);

    it('puts a spell in clay (HS-3)', async () => {
        await settle('study', { lectern: 'teak_eagle_lectern' });
        await give('rs:soft_clay', 'rs:cosmic_rune', 'rs:water_rune', 'rs:sapphire_ring');
        await home.use(13645, 'Study');
        await home.until(async () => (await home.screen()) === LECTERN.screen);
        const made = await hears(async () => {
            await home.press(LECTERN.screen, LECTERN.sapphire);
            await time.advance(2);
        });
        expect(countedFromFirst(made, ['228', 'moves 4067'])).toEqual([
            [0, '228'],
            [0, 'moves 4067'],
        ]);
    }, 300_000);

    it('picks letters for the hangman, and has the word (HS-5, HS-6)', async () => {
        await settle('games_room', { game: 'hangman' });
        await home.use(13404, 'Activate');
        await says('You activate the hangman game.');
        const word = async (): Promise<string> =>
            (await home.chat())
                .filter(text => text.startsWith('Hangman word: '))
                .at(-1)!
                .slice('Hangman word: '.length)
                .split('!')[0];
        const openBoard = async (): Promise<void> => {
            await clickInView(player, time, (await npc(FIGURE))!.ref, 'Guess-letter');
            await home.until(async () => (await player.look(0)).interfaces.chatbox === BOARD);
        };
        const press = (letter: string): Promise<void> => home.press(BOARD, letter.charCodeAt(0) - 'A'.charCodeAt(0));
        await openBoard();
        await home.press(BOARD, GUESS);
        const several = await hears(async () => {
            for (const letter of 'QQ') {
                await press(letter);
            }
        });
        expect(several.map(([, what]) => what).filter(what => /970|990/.test(what))).toEqual(['@970', '@990']);
        await home.press(BOARD, GUESS);
        const wrong = new Set(['Q']);
        let last: Line[] = [];
        for (let guesses = 0; guesses < 26 && (await word()).includes('_'); guesses++) {
            const shown = await word();
            const fits = WORDS.filter(
                each =>
                    each.length === shown.length &&
                    [...each].every((letter, at) => (shown[at] === '_' ? !shown.includes(letter) : shown[at] === letter)) &&
                    ![...wrong].some(letter => each.includes(letter)),
            );
            const holds = (letter: string): number => fits.filter(each => each.includes(letter)).length;
            const [best] = [...new Set(fits.join(''))]
                .filter(letter => !shown.includes(letter))
                .sort((one, two) => holds(two) - holds(one));
            await openBoard();
            last = await hears(() => press(best).then(() => time.advance(2)));
            if ((await word()) === shown) {
                wrong.add(best);
                expect(last.map(([, what]) => what)).toContain('970');
            }
        }
        expect(last.map(([, what]) => what).filter(what => /970|jingle/.test(what))).toEqual(['jingle 110']);
    }, 600_000);

    it("shuts the jester's box (HS-8)", async () => {
        await settle('games_room', { game: 'jester' });
        await home.use(13390, 'Activate');
        await says('You summon a jester.');
        await home.until(async () => (await npc('Jacky Jester')) !== undefined, 12);
        await home.use(13391, 'Activate');
        const shut = await hears(async () => {
            await home.choose('Click here to continue');
            await home.choose('Yes');
            await home.until(async () => (await home.see(13390)).length === 1, 15);
            await time.advance(1);
        });
        expect(countedFromFirst(shut, ['@2215'])).toEqual([[0, '@2215']]);
    }, 300_000);

    it('gets down from the beam, and is knocked off it (HS-9, HS-10)', async () => {
        await settle('combat_room', { ring: 'balance_beam', storage: 'extra_weapons_rack' });
        void visit(other.self, homeOf(home.self)!, () => true);
        await time.advance(4);
        const getsUp = async (who: AtHome, end: number): Promise<void> => {
            await who.standIn(ROOM, { x: end === 0 ? 1 : 6, y: 5 });
            who.self.inventory.clear();
            who.self.giveItem(PUGEL);
            await who.use(BEAM.ends[end], 'Stand-on');
            await time.advance(4);
        };
        await getsUp(home, 0);
        const down = await hears(() => home.use(BEAM.ends[0], 'Get-down').then(() => time.advance(4)));
        expect(countedFromFirst(down, ['@2461', 'moves 3598'])).toEqual([
            [0, '@2461'],
            [0, 'moves 3598'],
        ]);

        // And knocked off it by another: a blow in forty does it
        await getsUp(home, 0);
        await getsUp(other, 1);
        // Each to the tile of the middle that is next to them
        for (const [who, channel] of [
            [home, player],
            [other, friend],
        ] as const) {
            const { x } = who.self.position;
            const next = (await who.see(BEAM.middle)).find(({ at }) => Math.abs(at.x - x) === 1);
            if (next) {
                await clickInView(channel, time, next.ref, 'Stand-on');
                await time.advance(4);
            }
        }
        expect(other.self.position.x - home.self.position.x).toBe(1);
        home.self.skills.setLevel('defence', 1);
        const { entities } = await friend.look(15);
        const isUp = (): boolean => home.self.equipment.items[HAND]?.itemId === gameId(PUGEL);
        const fallen = await hears(async () => {
            await friend.click(
                entities.find(({ type, name }) => type === 'player' && name?.toLowerCase().endsWith('harness'))!.ref,
                'Attack',
            );
            for (let tick = 0; tick < 6000 && isUp(); tick++) {
                await time.advance(1);
                setHitpoints(home.self, maxHitpointsOf(home.self));
            }
        });
        expect(countedFromFirst(fallen, ['@2469', 'moves 3597'])).toEqual([
            [0, '@2469'],
            [0, 'moves 3597'],
        ]);
        home.self.skills.setLevel('defence', 99);
    }, 900_000);

    it('throws darts and shoots arrows (HS-11)', async () => {
        await settle('games_room', { ranging_game: 'dartboard' });
        wear(HAND, 'rs:bronze_dart', 20);
        const LANDS = ['@943', '@944'];
        const thrown = countedFromFirst(await hears(() => home.use(13400, 'Throw-at').then(() => time.advance(6))), ['2696', ...LANDS]);
        expect([thrown[0], thrown[1][0], thrown.length]).toEqual([[0, '2696'], 2, 2]);
        await settle('games_room', { ranging_game: 'archery_target' });
        wear(HAND, 'rs:shortbow');
        wear(QUIVER, 'rs:bronze_arrow', 20);
        const shot = countedFromFirst(await hears(() => home.use(13402, 'Shoot-at').then(() => time.advance(6))), ['2693', ...LANDS]);
        expect([shot[0], shot[1][0], shot.length]).toEqual([[0, '2693'], 3, 2]);
        home.self.equipment.clear();
        home.self.equipmentChanged();
    }, 300_000);

    it('opens a magic wardrobe (HS-14), and mends an arrow at the stand (HS-20)', async () => {
        await settle('costume_room', { magic_wardrobe: 'oak_wardrobe' });
        const [shut] = piecesOf('costume_room', 'magic_wardrobe')[0].objects;
        const opened = await hears(() => home.use(shut, 'Open').then(() => time.advance(5)));
        expect(countedFromFirst(opened, ['62:15', 'moves 536'])).toEqual([
            [0, '62:15'],
            [0, 'moves 536'],
        ]);
        await settle('workshop', { repair: 'armour_stand' });
        const [{ objects: stand }] = piecesOf('workshop', 'repair').filter(({ key }) => key === 'armour_stand');
        await give('rs:broken_arrow');
        const mended = await hears(() => home.useOn('rs:broken_arrow', stand[0], 8));
        expect(countedFromFirst(mended, ['2104', 'moves 3654'])).toEqual([
            [0, '2104'],
            [0, 'moves 3654'],
        ]);
    }, 400_000);

    it("has the dungeon's demon, hobgoblin and skeleton each sound like themselves (HS-15 to HS-17)", async () => {
        const BELOW = { ...ROOM, level: -1 };
        for (const [guard, name, attack] of [
            ['skeleton_guard', 'Skeleton', '775'],
            ['hobgoblin_guard', 'Hobgoblin', '468'],
        ]) {
            await settle('throne_room', { trapdoor: 'oak_trapdoor' }, [
                { kind: 'oubliette', ...BELOW, turn: 0, pieces: { prison: 'oak_cage', ladder: 'oak_ladder', guard } },
            ]);
            await hearsItFight(BELOW, name, attack);
        }
        await settle('throne_room', { trapdoor: 'oak_trapdoor' }, [
            { kind: 'treasure_room', ...BELOW, turn: 0, pieces: { monster: 'demon', treasure: 'wooden_crate' } },
        ]);
        await hearsItFight(BELOW, 'Demon', '397');
    }, 600_000);

    /** Turns the mode on and stands by whoever lives there: every time it is seen to move at the player, this is heard in the tick. */
    const hearsItFight = async (room: { x: number; y: number; level: number }, name: string, attack: string): Promise<void> => {
        // By hand: the lever is another scene's (house-challenge)
        setMode(homeOf(home.self)!, 'challenge');
        await home.standIn(room, { x: 1, y: 1 });
        const { index, at } = (await npc(name))!;
        // Beside it, and outside the cage it guards
        const beside = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ].map(([dx, dy]) => new Position(at.x + dx, at.y + dy, home.self.position.level));
        home.self.teleport(beside.find(tile => isFree(home.self, tile))!, true, true);
        const moved: number[] = [];
        // Heard as long as it is watched, and no tick more
        const heard = await writesDown(time, async () => {
            for (let tick = 0; tick < 30; tick++) {
                const { observations } = await time.advance(1);
                moved.push(...observations.filter(o => o.type === 'npc.animation' && o.index === index).map(o => Number(o.tick)));
                setHitpoints(home.self, maxHitpointsOf(home.self));
            }
        });
        const when = heard.filter(([, what]) => what === attack).map(([tick]) => tick);
        expect([name, when.length > 2]).toEqual([name, true]);
        expect(when.filter(tick => !moved.includes(tick))).toEqual([]);
    };

    it('picks the locks of a guest: a cage and a door (HS-12, HS-13), and strikes a stone out of turn (HS-7)', async () => {
        const BELOW = { ...ROOM, level: -1 };
        const CORRIDOR = { x: 0, y: 2, level: -1 };
        home.self.arena?.close();
        await other.settle([
            { kind: 'throne_room', ...ROOM, turn: 0, pieces: { trapdoor: 'oak_trapdoor' } },
            { kind: 'oubliette', ...BELOW, turn: 0, pieces: { prison: 'oak_cage', ladder: 'oak_ladder' } },
            { kind: 'corridor', ...CORRIDOR, turn: 0, pieces: { door_1: 'oak_door' } },
        ]);
        void visit(home.self, homeOf(other.self)!, () => true);
        await time.advance(4);
        setMode(homeOf(other.self)!, 'challenge');
        const picks = async (door: number, opens: string): Promise<Line[]> => {
            for (let tries = 0; tries < 10; tries++) {
                const heard = await hears(() => home.use(door, 'Pick-lock').then(() => time.advance(7)));
                if (heard.some(([, what]) => what === opens)) {
                    return heard;
                }
            }
            throw new Error('It never gave');
        };
        await home.standIn(BELOW, { x: 3, y: 3 });
        expect(countedFromFirst(await picks(13314, '67'), ['moves 3692', '2419', '67'])).toEqual([
            [0, 'moves 3692'],
            [4, '2419'],
            [4, '2419'],
            [4, '67'],
        ]);
        await home.standIn(CORRIDOR, { x: 3, y: 6 });
        expect(countedFromFirst(await picks(13344, '81'), ['moves 3692', '2407:5', '2419', '81'])).toEqual([
            [0, 'moves 3692'],
            [1, '2407:5'],
            [1, '2419'],
            [1, '81'],
        ]);

        home.self.arena?.close();
        await other.settle([{ kind: 'games_room', ...ROOM, turn: 0, pieces: { stone: 'marble_attack_stone' } }]);
        void visit(home.self, homeOf(other.self)!, () => true);
        await time.advance(4);
        await other.standIn(ROOM, { x: 3, y: 4 });
        await home.standIn(ROOM, { x: 4, y: 5 });
        await home.use(13394, 'Set-up');
        await says('You activate the stone.');
        const hit = async (): Promise<Line[]> =>
            hears(async () => {
                await clickInView(player, time, (await npc('Combat stone'))!.ref, 'Hit');
                await time.advance(6);
            });
        await hit();
        const stone = (await friend.look(15)).entities.find(({ type, name }) => type === 'npc' && name === 'Combat stone')!;
        await clickInView(friend, time, stone.ref, 'Hit');
        await time.advance(6);
        expect((await hit()).map(([, what]) => what)).toContain('@955');
        expect((await hit()).map(([, what]) => what).filter(what => what === '990' || what === '@955')).toEqual(['990']);
    }, 900_000);
});
