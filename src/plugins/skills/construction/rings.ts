import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Area } from '@engine/world/map/area';
import type { FightMeans } from '@plugins/combat/core/strategy';
import type { LandscapeObject } from '@runejs/filestore';
import type { Home } from './home';
import type { OwnedRoom } from './owned-house';
import { NOTHING, piecesOf, rooms } from './rooms';

/**
 * The rings of a combat room: where one fights in each, what one may have on there, and what one fights with (Jagex's manual, article 2566, 25 August
 * 2006; the game book: "boxers may fight bare-fisted if they wish", "any weapons can be used in the fencing ring, but no armour of any kind can be worn").
 * What is said of it is recorded (OSRS, rsprox 2770, 2772, 2773). That the boxing and fencing rings take no combat spells is the OSRS wiki's.
 *
 * UNVERIFIED (MF-154): the words for another way of fighting are ours. A film of 2006-07 or a recording of it refused would settle them.
 */
export type RingKind = 'boxing_ring' | 'fencing_ring' | 'combat_ring' | 'ranging_pedestals' | 'balance_beam';

interface Rules {
    /** Whether this may be worn or held there. */
    wears: (item: ItemDetails) => boolean;
    /** Said to one who wants in with something else on. */
    onlyThat: string;
    /** Said to one who is in and puts something else on. */
    onlyPutsOn: string;
    means: readonly FightMeans[];
    /** Said to one who fights by other means. */
    onlyThose: string;
}

const GLOVES = ['rs:boxing_gloves', 'rs:boxing_gloves:7673'];
export const PUGEL = 'rs:pugel';

const slotOf = ({ equipmentData }: ItemDetails): string | undefined => equipmentData?.equipmentSlot;
const anything = (): boolean => true;
const EVERY_MEANS: readonly FightMeans[] = ['melee', 'ranged', 'magic'];

export const RINGS: Readonly<Record<RingKind, Rules>> = {
    boxing_ring: {
        wears: ({ gameId: id }) => GLOVES.some(key => gameId(key) === id),
        onlyThat: "You can't wear weapons or armour in the boxing ring (except boxing gloves).",
        onlyPutsOn: "You can't equip any item other than the boxing gloves in the boxing ring.",
        means: ['melee'],
        onlyThose: 'You can only box in the boxing ring.',
    },
    fencing_ring: {
        wears: item => ['main_hand', 'quiver'].includes(slotOf(item) ?? ''),
        onlyThat: "You can't wear any armour in the fencing ring.",
        onlyPutsOn: 'You can only equip weapons in the fencing ring.',
        means: ['melee', 'ranged'],
        onlyThose: 'You cannot use combat spells in the fencing ring.',
    },
    combat_ring: { wears: anything, onlyThat: '', onlyPutsOn: '', means: EVERY_MEANS, onlyThose: '' },
    ranging_pedestals: {
        wears: anything,
        onlyThat: '',
        onlyPutsOn: '',
        means: ['ranged', 'magic'],
        onlyThose: 'You can only use ranged or magic attacks from here.',
    },
    balance_beam: {
        wears: item => !['main_hand', 'off_hand'].includes(slotOf(item) ?? ''),
        onlyThat: 'You must free your hands so you can wield the pugel stick.',
        onlyPutsOn: 'You cannot equip weapons or shields on the balance beam.',
        means: ['melee'],
        onlyThose: 'You can only use a pugel on the balance beam.',
    },
};

/** Each ring's objects, by its kind. */
export const objectsOf = (kind: RingKind): number[] => [
    ...new Set(
        piecesOf('combat_room', 'ring')
            .find(({ key }) => key === kind)!
            .objects.filter(id => id !== NOTHING),
    ),
];

export type Tile = { x: number; y: number };

/** On the floor. */
const FLOOR = 22;

/** The ring built in a combat room, and the tiles one fights on in it: sixteen, two that stand apart, or four in a row. */
export const ringIn = (home: Home, room: OwnedRoom): { kind: RingKind; tiles: Tile[] } | undefined => {
    const spot = rooms.get(room.kind)?.spots.find(({ key }) => key === 'ring');
    const piece = spot?.pieces.find(({ key }) => key === room.pieces.ring);
    if (!spot || !piece) {
        return undefined;
    }
    const laid = ({ type, objectId }: LandscapeObject): boolean =>
        type === FLOOR && spot.hotspots.includes(objectId) && piece.objects[spot.hotspots.indexOf(objectId)] !== NOTHING;
    const tiles = home
        .hotspotsIn(room)
        .filter(laid)
        .map(({ x, y }) => ({ x, y }))
        .sort((one, other) => one.x - other.x || one.y - other.y);
    return { kind: piece.key as RingKind, tiles };
};

/** The square round these tiles. */
export const around = (tiles: Tile[], level: number): Area => {
    const [xs, ys] = [tiles.map(({ x }) => x), tiles.map(({ y }) => y)];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1, level };
};

/** The tile of these that is nearest, and the first of those as near. */
export const nearestOf = (tiles: Tile[], { x, y }: Tile): Tile => {
    const far = (tile: Tile): number => Math.hypot(tile.x - x, tile.y - y);
    return tiles.reduce((nearest, tile) => (far(tile) < far(nearest) ? tile : nearest));
};

/** What stands on the edge of its tile, by its turn: west, north, east, south. The tile on the other side of it. */
const OVER_THE_EDGE = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];
export const across = ({ x, y, orientation }: LandscapeObject): Tile => {
    const [dx, dy] = OVER_THE_EDGE[orientation];
    return { x: x + dx, y: y + dy };
};

export const isSame = (one: Tile, other: Tile): boolean => one.x === other.x && one.y === other.y;
