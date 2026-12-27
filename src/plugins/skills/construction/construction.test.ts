import { gameId } from '@engine/config/item-keys';
import { Filestore, loadXteaRegionFiles } from '@runejs/filestore';
import { piecesFor, standsFor } from './home';
import {
    GROUND_PLANE,
    type OwnedHouse,
    type OwnedRoom,
    STAIRS,
    beyond,
    exitPortals,
    fitsThePlot,
    flightThrough,
    leadsDown,
    turnsThatMeet,
    widestAt,
} from './owned-house';
import { roofOver } from './roofs';
import { NOTHING, type Piece, hasDoorway, looksOf, piecesOf, rooms } from './rooms';
import { DUNGEON_DOORWAY, type Style, inStyle, styles } from './styles';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

describe("the rooms' data", () => {
    const store = new Filestore('cache', { xteas: {} });
    const objectOf = (id: number) => store.configStore.objectStore.getObject(id)!;
    let placed: { objectId: number; type: number; x: number; y: number; level: number; orientation: number }[];
    const SQUARES = [
        { x: 29, y: 79 },
        { x: 30, y: 79 },
    ];

    beforeAll(async () => {
        const withKeys = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        placed = SQUARES.flatMap(({ x, y }) => withKeys.regionStore.getLandscapeFile(x, y)!.landscapeObjects);
    });
    const inRoom = (style: Style) => (corner: { x: number; y: number }) => {
        const { x, y, level } = inStyle(style, corner);
        return placed.filter(object => (object.x & ~7) === x && (object.y & ~7) === y && object.level === level);
    };
    const everyRoom = Object.values(styles).flatMap(style => [...rooms.values()].map(room => ({ ...room, style, look: style.name })));

    it.each(everyRoom)(
        '$look, $name: every hotspot of its map is a spot or a doorway, and the other way about',
        ({ from, top, spots, doors, waiting, below, style }) => {
            const built = [from, ...(top ? [top] : [])]
                .flatMap(inRoom(style))
                .filter(({ objectId }) => objectOf(objectId).options?.includes('Build'));
            const [ways, places] = [true, false].map(way =>
                built.filter(({ objectId }) => (objectId in style.doors || objectId === DUNGEON_DOORWAY) === way),
            );
            const sorted = (all: number[]) => [...new Set(all)].sort((a, b) => a - b);
            // A chapel's windows and a throne room's floor have a hotspot for each style
            const elsewhere = Object.values(styles)
                .filter(other => other !== style)
                .flatMap(({ chapelWindow, throneFloor }) => [chapelWindow, throneFloor]);
            // The dungeon's stairs have one place or the other, by the style
            const stairs = below ? (spots.find(({ key }) => key === STAIRS)?.hotspots ?? []) : [];
            const stairsHere = stairs.filter(id => places.some(({ objectId }) => objectId === id));
            expect(stairsHere).toHaveLength(stairs.length ? 1 : 0);
            const notHere = [...elsewhere, ...stairs.filter(id => !stairsHere.includes(id))];
            const known = [...spots.flatMap(({ hotspots }) => hotspots), ...waiting].filter(id => !notHere.includes(id));
            expect(sorted(places.map(({ objectId }) => objectId))).toEqual(sorted(known));
            expect(sorted(ways.map(({ orientation }) => orientation))).toEqual(doors);
        },
    );

    it.each(Object.values(styles))(
        '$name: its walls are those of its rooms in the map, and its doors open',
        ({ wall, window, doors, ...style }) => {
            const parlour = inRoom({ wall, window, doors, ...style })(rooms.get('parlour')!.from);
            const paint = (id: number) => {
                const { contrast, ambient } = objectOf(id).rendering!;
                return [objectOf(id).solid, contrast, ambient];
            };
            expect(parlour.filter(({ type }) => type === 0).map(({ objectId }) => paint(objectId))).toContainEqual(paint(wall));
            // One that shares its light has none when it is put up after the map has loaded: black
            expect(objectOf(wall).rendering!.nonFlatShading).toBe(false);
            for (const leaf of Object.values(doors)) {
                expect(objectOf(leaf).options?.[0]).toBe('Open');
            }
            expect(objectOf(window).options).toBeUndefined();
        },
    );

    const pieces = [...rooms.values()].flatMap(({ name, spots }) =>
        spots.flatMap(spot => spot.pieces.map(piece => ({ name, spot, piece }))),
    );

    /** Before the workshop's benches; they come and go with those, and say nothing by themselves. */
    const STOOLS = [15440, 15442];
    /** The rail along a balance beam, poh_agility_rail, "Nothing" to the cache: it is taken out by the beam. */
    const RAIL = 13141;
    /** The floor under what burns or lives in an oubliette, which is seen through and says nothing (poh_oubliette_invisible_floor_mid...). */
    const SEEN_THROUGH = [13338, 13339, 13340];
    const silent = [RAIL, ...SEEN_THROUGH];
    /** Monsters larger than the place they are put in. */
    const LARGER = ['kalphite_soldier', 'tok_xil', 'dagannoth', 'steel_dragon', 'rocnar'];

    it.each(pieces)('$name, $spot.key: $piece.key can be built, and taken out again', ({ spot, piece }) => {
        expect(piece.objects).toHaveLength(spot.hotspots.length);
        for (const id of looksOf(piece).filter((id, index) => !silent.includes(id) && !STOOLS.includes(spot.hotspots[index]))) {
            expect(objectOf(id).options?.[4]).toBe('Remove');
        }
        piece.objects.forEach((id, index) => {
            if (id === NOTHING || LARGER.includes(piece.key)) {
                return;
            }
            const size = (object: ReturnType<typeof objectOf>) => [object.rendering?.sizeX ?? 1, object.rendering?.sizeY ?? 1];
            expect(size(objectOf(id))).toEqual(size(objectOf(spot.hotspots[index])));
        });
        for (const key of [piece.icon, ...Object.keys(piece.materials)]) {
            expect([key, gameId(key) > 0]).toEqual([key, true]);
        }
    });

    it('gilds a throne of oak, as until April 2007', () => {
        const throne = pieces.find(({ piece }) => piece.key === 'gilded_throne')!.piece;
        expect(throne.materials).toEqual({ 'rs:oak_plank': 5, 'rs:marble_block': 2, 'rs:gold_leaf:8784': 3 });
    });
});

describe('the roofs', () => {
    it('are in the map for every style: slopes on every tile, or a parapet round a flat one', async () => {
        const store = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        const FLAT = [styles.whitewashed_stone, styles.fancy_stone];
        for (const style of Object.values(styles)) {
            for (const x of [1864, 1880, 1896]) {
                const at = inStyle(style, { x, y: 5072 });
                const there = store.regionStore
                    .getLandscapeFile(at.x >> 6, at.y >> 6)!
                    .landscapeObjects.filter(
                        object => object.x >> 3 === at.x >> 3 && object.y >> 3 === at.y >> 3 && object.level === at.level,
                    );
                expect(there).toHaveLength(FLAT.includes(style) ? 28 : 64);
            }
        }
    });
});

describe('the rings of a combat room', () => {
    const [boxing, , , pedestals, beam] = piecesOf('combat_room', 'ring');
    const { hotspots } = rooms.get('combat_room')!.spots.find(({ key }) => key === 'ring')!;
    const laid = (piece: Piece): number => piece.objects.filter(id => id !== NOTHING).length;
    const ROOM: OwnedRoom = { kind: 'combat_room', x: 0, y: 0, level: 0, turn: 0, pieces: {} };
    const standing = (ring: string, hotspot: number, building: boolean) => {
        const room = { ...ROOM, pieces: { ring } };
        return standsFor({ objectId: hotspot, orientation: 0 }, { town: 'rimmington', style: 'basic_wood', rooms: [room] }, room, building);
    };

    it('take what Jagex named their hotspots for: the square, two pedestals, or a beam', () => {
        expect([laid(boxing), laid(pedestals), laid(beam)]).toEqual([16, 6, 7]);
    });

    it('leave the rest of the floor bare, while building too', () => {
        const middle = hotspots.indexOf(15292);
        expect([boxing, pedestals].map(({ objects }) => objects[middle])).toEqual([13127, NOTHING]);
        expect([true, false].map(building => standing('ranging_pedestals', 15292, building))).toEqual([null, null]);
        expect(standing('boxing_ring', 15292, false)).toBe(13127);
    });
});

describe('what stands in a house', () => {
    const garden: OwnedRoom = { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } };
    const parlour = (x: number, y: number, turn = 0, pieces = {}): OwnedRoom => ({ kind: 'parlour', x, y, level: 0, turn, pieces });
    const house = (...more: OwnedRoom[]): OwnedHouse => ({ town: 'rimmington', style: 'basic_wood', rooms: [garden, ...more] });
    const [WEST, NORTH, EAST, SOUTH] = [0, 1, 2, 3];
    const CHAIR = { objectId: 15410, orientation: 0 };
    const doorway = (orientation: number) => ({ objectId: 15313, orientation });

    it('is what was built, and the hotspots only while building', () => {
        const room = parlour(0, 1, 0, { chair_1: 'oak_chair', rug: 'rug' });
        expect(standsFor(CHAIR, house(room), room, true)).toBe(13584);
        expect(standsFor(CHAIR, house(room), room, false)).toBe(13584);
        expect([15413, 15414, 15415].map(objectId => standsFor({ objectId, orientation: 0 }, house(room), room, false))).toEqual([
            13593, 13592, 13591,
        ]);
        const other = { objectId: 15411, orientation: 0 };
        expect(standsFor(other, house(room), room, true)).toBe(15411);
        expect(standsFor(other, house(room), room, false)).toBeNull();
    });

    it('has doors to the garden and the open, none between rooms, and a wall where the next room has no doorway', () => {
        const room = parlour(0, 1);
        expect(standsFor(doorway(SOUTH), house(room), room, true)).toBe(15313);
        expect(standsFor(doorway(SOUTH), house(room), room, false)).toBe(13100);
        expect(standsFor(doorway(EAST), house(room), room, false)).toBe(13100);
        expect(standsFor(doorway(NORTH), house(room), garden, false)).toBeNull();
        const facing = parlour(1, 1);
        expect(standsFor(doorway(EAST), house(room, facing), room, false)).toBeNull();
        // A parlour has no doorway on its fireplace's side: turned three quarters, that is the west
        const back = parlour(1, 1, 3);
        expect(hasDoorway(rooms.get('parlour')!, 3, WEST)).toBe(false);
        expect(standsFor(doorway(EAST), house(room, back), room, false)).toBe(13098);
    });

    it('has windows to the open and the garden, and plain wall towards another room', () => {
        const room = parlour(0, 1);
        const window = (orientation: number) => ({ objectId: 13830, orientation });
        const both = house(room, parlour(1, 1));
        for (const building of [true, false]) {
            expect([WEST, NORTH, EAST, SOUTH].map(side => standsFor(window(side), both, room, building))).toEqual([
                13099, 13099, 13098, 13099,
            ]);
        }
    });

    it('has hangings in place of curtains on a wall towards another room', () => {
        const room = parlour(0, 1, 0, { curtains: 'opulent_curtains' });
        const curtain = (orientation: number) => ({ objectId: 15419, orientation });
        const both = house(room, parlour(1, 1));
        expect([WEST, EAST, SOUTH].map(side => standsFor(curtain(side), both, room, false))).toEqual([13605, 13608, 13605]);
    });

    it("has a chapel's altar, statues and windows its icon's, and Saradomin's without one", () => {
        const pieces = { altar: 'gilded_altar', statues: 'large_statues', windows: 'stained_glass' };
        const chapel = (icon?: string): OwnedRoom => ({
            kind: 'chapel',
            x: 0,
            y: 1,
            level: 0,
            turn: 0,
            pieces: icon ? { ...pieces, icon } : pieces,
        });
        const seen = (icon?: string): (number | null)[] => {
            const room = chapel(icon);
            return [15270, 15275, 13730].map(objectId => standsFor({ objectId, orientation: NORTH }, house(room), room, false));
        };
        expect(seen()).toEqual([13197, 13273, 13259]);
        expect(seen('saradomin_icon')).toEqual(seen());
        expect(seen('guthix_symbol')).toEqual([13199, 13276, 13257]);
        expect(seen('zamorak_icon')).toEqual([13198, 13279, 13261]);
        // Bob has no altar of his own
        expect(seen('icon_of_bob')).toEqual([13197, 13282, 13255]);
    });

    it('has plain windows in a chapel until others are built, by the style, and wall where another room is', () => {
        const bare: OwnedRoom = { kind: 'chapel', x: 0, y: 1, level: 0, turn: 0, pieces: {} };
        const window = (objectId: number, orientation: number) => ({ objectId, orientation });
        const both = house(bare, parlour(1, 1));
        expect([true, false].map(building => standsFor(window(13730, NORTH), both, bare, building))).toEqual([13730, 13099]);
        expect([true, false].map(building => standsFor(window(13730, EAST), both, bare, building))).toEqual([13098, 13098]);
        const stone = { ...both, style: 'basic_stone' };
        const glazed = { ...bare, pieces: { windows: 'shuttered_window' } };
        expect(standsFor(window(13728, NORTH), stone, bare, false)).toBe(13091);
        expect(standsFor(window(13728, NORTH), stone, glazed, false)).toBe(13226);
    });

    it('shows no hotspot nothing can be built on yet', () => {
        const room: OwnedRoom = { kind: 'dining_room', x: 0, y: 1, level: 0, turn: 0, pieces: {} };
        for (const objectId of rooms.get('dining_room')!.waiting) {
            expect(standsFor({ objectId, orientation: 1 }, house(room), room, true)).toBeNull();
        }
    });

    it('lets a room be turned only so that a doorway meets the one it is built from', () => {
        const kind = rooms.get('parlour')!;
        for (const side of [WEST, NORTH, EAST, SOUTH]) {
            const turns = turnsThatMeet(kind, side);
            expect(turns).toHaveLength(3);
            expect(turns.every(turn => hasDoorway(kind, turn, (side + 2) % 4))).toBe(true);
        }
        expect(turnsThatMeet(rooms.get('garden')!, EAST)).toEqual([0, 1, 2, 3]);
    });

    it('fits the plot of its owner, which grows with their level', () => {
        expect([1, 14, 15, 44, 60, 99].map(widestAt)).toEqual([3, 3, 4, 5, 7, 7]);
        const long = house(parlour(0, 1), parlour(0, 2));
        expect(fitsThePlot(long, { x: 0, y: 3, level: 0 }, 3)).toBe(false);
        expect(fitsThePlot(long, { x: 0, y: -1, level: 0 }, 3)).toBe(false);
        expect(fitsThePlot(long, { x: 1, y: 2, level: 0 }, 3)).toBe(true);
        expect(beyond({ x: 0, y: 2, level: 0 }, NORTH)).toEqual({ x: 0, y: 3, level: 0 });
    });

    const hall = (level: number, turn = 0, stairs?: string): OwnedRoom => ({
        kind: level < 0 ? 'dungeon_stairs' : 'skill_hall',
        x: 0,
        y: 1,
        level,
        turn,
        pieces: stairs ? { stairs } : {},
    });

    it('has one flight of stairs between two halls that are turned alike, and walls all round above', () => {
        const [below, above] = [hall(0), hall(1)];
        const both = house(below, above);
        expect(flightThrough(both, below)).toEqual([above, below]);
        expect(flightThrough(both, above)).toEqual([above, below]);
        const turned = hall(1, 1);
        expect(flightThrough(house(below, turned), below)).toEqual([below]);
        expect(flightThrough(house(below, turned), turned)).toEqual([turned]);
        expect([NORTH, EAST].map(side => standsFor(doorway(side), both, below, false))).toEqual([13100, 13100]);
        expect([NORTH, EAST].map(side => standsFor(doorway(side), both, above, false))).toEqual([13098, 13098]);
    });

    it.each([
        { stairs: 'oak_staircase', through: [1, 0], alone: [-1] },
        { stairs: 'spiral_staircase', through: [1, 0, -1], alone: [1, 0, -1] },
    ])('has a $stairs through as many floors as it may lead to', ({ stairs, through, alone }) => {
        const [above, ground, dungeon] = [1, 0, -1].map(level => hall(level, 0, stairs));
        const all = house(above, ground, dungeon);
        const floors = (room: OwnedRoom): number[] => flightThrough(all, room).map(({ level }) => level);
        expect([above, ground, dungeon].map(floors)).toEqual([through, through, alone]);
        expect([above, ground, dungeon].map(room => leadsDown(all, room))).toEqual([true, false, false]);
        // With nothing above it the hall is the head of the stairs, whichever they are
        const lower = house(ground, dungeon);
        expect(flightThrough(lower, ground)).toEqual([ground, dungeon]);
        expect(leadsDown(lower, ground)).toBe(stairs === 'oak_staircase');
    });

    it('has a dungeon walled in all round, but for where its rooms meet', () => {
        const corridor = (y: number): OwnedRoom => ({ kind: 'corridor', x: 0, y, level: -1, turn: 0, pieces: {} });
        const [first, second] = [corridor(1), corridor(2)];
        const dungeon = house(parlour(0, 1), first, second);
        const opening = (orientation: number) => ({ objectId: 15317, orientation });
        expect([SOUTH, NORTH].map(side => standsFor(opening(side), dungeon, first, false))).toEqual([13098, null]);
        expect([SOUTH, NORTH].map(side => standsFor(opening(side), dungeon, first, true))).toEqual([15317, 15317]);
    });

    it('shows its traps while it is being built alone', () => {
        const room: OwnedRoom = { kind: 'corridor', x: 0, y: 1, level: -1, turn: 0, pieces: { trap_1: 'man_trap' } };
        const trap = { objectId: 15324, orientation: 0 };
        expect([true, false].map(building => standsFor(trap, house(room), room, building))).toEqual([13357, 13362]);
    });

    it('has a roof on every top room but the garden, by the roofs beside it', () => {
        const [TWO, THREE, FOUR] = [1864, 1880, 1896].map(x => ({ x, y: 5072 }));
        const roofs = (...rooms: OwnedRoom[]) => rooms.map(room => roofOver(house(...rooms), room));
        const row = [parlour(1, 1), parlour(2, 1), parlour(3, 1)];
        expect(roofs(...row)).toEqual(row.map(() => ({ from: TWO, turn: 1 })));
        expect(roofs(parlour(0, 1), parlour(0, 2))).toEqual([0, 0].map(turn => ({ from: TWO, turn })));
        // A corner, and three and four together
        expect(roofs(parlour(1, 1), parlour(1, 2), parlour(2, 1))[0]).toEqual({ from: THREE, turn: 0 });
        const cross = [parlour(2, 2), parlour(1, 2), parlour(2, 3), parlour(3, 2), parlour(2, 1)];
        expect(roofs(...cross)[0]).toEqual({ from: FOUR, turn: 0 });
        expect([4, 1, 2, 3].map(without => roofs(...cross.filter((_, at) => at !== without))[0])).toEqual(
            [3, 0, 1, 2].map(turn => ({ from: THREE, turn })),
        );
        expect(roofOver(house(), garden)).toBeUndefined();
    });

    it('has the roof of an upper room above it, and none where that stands, nor over the dungeon', () => {
        const [below, above] = [parlour(0, 1), { ...parlour(0, 1), level: 1 }];
        const dungeon: OwnedRoom = { kind: 'corridor', x: 0, y: 2, level: -1, turn: 0, pieces: {} };
        const beside = parlour(1, 1);
        const all = house(below, above, beside, dungeon);
        expect([below, above, beside, dungeon].map(room => roofOver(all, room)?.turn)).toEqual([undefined, 0, 0, undefined]);
    });

    it('stands on something everywhere: a dungeon room, or a storey of nothing, which nobody walks on', async () => {
        const [over, dungeon] = [parlour(0, 1), { ...parlour(0, 1), kind: 'dungeon_stairs', level: -1 }];
        for (const style of Object.keys(styles)) {
            const pieces = piecesFor({ ...house(over, dungeon), style });
            const below = pieces[GROUND_PLANE - 1].flat();
            expect(pieces[GROUND_PLANE].flat().filter(piece => !piece)).toEqual([]);
            expect(below.filter(piece => !piece)).toEqual([]);
            // The first garden is in the middle of the plot
            const middle = (pieces[0].length - 1) / 2;
            const { x, y } = rooms.get('dungeon_stairs')!.from;
            expect(pieces[GROUND_PLANE - 1][middle][middle + 1]).toEqual({ from: inStyle(styles[style], { x, y }), turn: 0 });
            const nothing = new Set(below.filter(piece => piece!.shut));
            expect([nothing.size, below.filter(piece => nothing.has(piece)).length]).toEqual([1, below.length - 1]);
        }
        const { x, y, level } = piecesFor(house())[GROUND_PLANE - 1][0][0]!.from;
        const store = new Filestore('cache', { xteas: await loadXteaRegionFiles('data/config/xteas') });
        const map = store.regionStore.getMapFile(x >> 6, y >> 6)!;
        const across = Array.from({ length: 8 }, (_, i) => i);
        const ofAll = (of: ArrayLike<number>[][]): number[] => [
            ...new Set(across.flatMap(dx => across.map(dy => of[level][(x & 63) + dx][(y & 63) + dy]))),
        ];
        const STOREY = 30;
        expect([map.tileHeights, map.tileUnderlayIds, map.tileOverlayIds].map(ofAll)).toEqual([[STOREY], [0], [0]]);
        const { landscapeObjects } = store.regionStore.getLandscapeFile(x >> 6, y >> 6)!;
        expect(landscapeObjects.filter(o => o.x >> 3 === x >> 3 && o.y >> 3 === y >> 3 && o.level === level)).toEqual([]);
    });

    it('counts its ways out', () => {
        expect(exitPortals(house(parlour(0, 1)))).toBe(1);
        expect(exitPortals(house({ ...garden, x: 1 }))).toBe(2);
    });
});
