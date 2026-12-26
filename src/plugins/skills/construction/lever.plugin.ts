import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { type Mode, modeOf, playersOn, setMode } from './dungeon';
import { type Home, homeOf } from './home';
import { type OwnedRoom, planeOf, roomAt } from './owned-house';
import { HEARD, fall } from './pitfall';
import { around } from './rings';
import { piecesOf, rooms } from './rooms';
import { leaveHouse, watchHouses } from './visits';

/**
 * The lever of a throne room. Pulled, it works what is hidden in the floor: "a fiendish trap for your visitors. Higher level traps can drop people into a dungeon
 * (Oubliette) below, or even expel them from your house!" (Jagex's manual, article 2572, 28 August 2006); its other option turns the dungeon's dangers on and off
 * (dungeon.ts). Words, gestures, sounds and ticks are recorded (OSRS, rsprox 2857 to 2860, 2873, 2904).
 *
 * UNVERIFIED (MF-164): that nobody but the owner may pull it, and what they are told. A film of 2006-07 of a guest at it would settle it.
 */
const NOT_THEIRS = 'Only the house owner can use the lever.';
const NOTHING_TO_WORK = 'There is no fiendish mechanism for the lever to activate.';
const NO_OUBLIETTE = 'You must build an oubliette below your throne room for the trapdoor to function.';

/** human_pull_lever, and poh_lever_pull on the lever itself. */
const PULLS = 3611;
const PULLED = 3612;
const LEVER = 'rs:sound/lever';

/** A hole in the floor (deserttreasure_pitfall), and pitfall2 as each of the four opens. */
const HOLE = 6521;
const HOLE_TICKS = 7;
const HOLE_OPENS = { sound: 'rs:sound/pitfall2', delay: 8 };
/** Off the floor and down below, and from there to the ground. */
const DOWN_TICKS = 6;
const LIES_TICKS = 3;

type Choice = 'release' | 'drop' | 'expel';
interface Cage {
    object: number;
    /** One on each of the four tiles, or one over them all. */
    onEach: boolean;
    sound: string;
    choices: [string, Choice | undefined][];
}
/** The choices of the last are Jagex's three; OSRS has added one. */
const CAGES: Record<string, Cage> = {
    steel_cage: {
        object: 13681,
        onEach: true,
        sound: 'rs:sound/poh_dropcage',
        choices: [
            ['Release', 'release'],
            ['Cancel', undefined],
        ],
    },
    lesser_magic_cage: {
        object: 13682,
        onEach: false,
        sound: 'rs:sound/poh_smallcage',
        choices: [
            ['Release', 'release'],
            ['Teleport to oubliette', 'drop'],
            ['Cancel', undefined],
        ],
    },
    greater_magic_cage: {
        object: 13683,
        onEach: false,
        sound: 'rs:sound/poh_bigcage',
        choices: [
            ['Release', 'release'],
            ['Drop into oubliette', 'drop'],
            ['Expel from house', 'expel'],
        ],
    },
};

/** Who is caught in a throne room's cage. */
interface Caught {
    home: Home;
    bars: LandscapeObject[];
    holds: Map<Player, Hold>;
}
const caught = new Map<OwnedRoom, Caught>();

const floorSpot = rooms.get('throne_room')!.spots.find(({ key }) => key === 'floor')!;
const floorOf = (home: Home, room: OwnedRoom): LandscapeObject[] =>
    home.hotspotsIn(room).filter(({ objectId }) => floorSpot.hotspots.includes(objectId));

const soundAt = (home: Home, { x, y, level }: LandscapeObject, sound: string): void =>
    activeWorld.playLocationSound(new Position(x, y, level), home.instance.instanceId, sound, 1, HEARD);

const pullIt = (player: Player, home: Home, lever: LandscapeObject): void => {
    player.playAnimation(PULLS);
    home.instance.animateGameObject(lever, PULLED);
};

const letGo = (room: OwnedRoom): Player[] => {
    const cage = caught.get(room);
    if (!cage) {
        return [];
    }
    caught.delete(room);
    cage.bars.forEach(bar => cage.home.instance.despawnGameObject(bar));
    cage.holds.forEach(hold => hold.release());
    return [...cage.holds.keys()].filter(player => homeOf(player) === cage.home);
};
const letAllGo = (home: Home): void => home.house.rooms.forEach(letGo);
watchHouses({
    ownerOut: letAllGo,
    out: player =>
        caught.forEach(({ holds }) => {
            holds.get(player)?.release();
            holds.delete(player);
        }),
    anew: owner => {
        const home = homeOf(owner);
        if (home) {
            letAllGo(home);
        }
    },
});

/** The floor gives way under these players, if there is an oubliette for them to fall into. */
const giveWay = (owner: Player, home: Home, room: OwnedRoom, lever: LandscapeObject, victims: Player[]): boolean => {
    const below = { ...room, level: room.level - 1 };
    if (roomAt(home.house, below)?.kind !== 'oubliette') {
        owner.sendMessage(NO_OUBLIETTE);
        return false;
    }
    pullIt(owner, home, lever);
    owner.sendMessage('The trapdoor opens!');
    soundAt(home, lever, 'rs:sound/trapdoor_open');
    const floor = floorOf(home, room);
    for (const tile of floor) {
        const standing = home.standingOn(tile);
        if (standing) {
            home.swap(standing, HOLE);
        }
        owner.playSound(HOLE_OPENS.sound, 1, HOLE_OPENS.delay);
    }
    void schedule(HOLE_TICKS).then(() => home.showSpot(room, floorSpot));
    for (const victim of victims) {
        victim.sendMessage('You fall through the trapdoor!');
        const { x, y } = victim.position;
        void fall(victim, new Position(x, y, planeOf(below)), { down: DOWN_TICKS, lies: LIES_TICKS });
    }
    return true;
};

const drop = (owner: Player, home: Home, room: OwnedRoom, lever: LandscapeObject): void => {
    const { bars, holds } = caught.get(room)!;
    const victims = [...holds.keys()];
    // Those who are held cannot be moved out of it: they are let go in the moment the floor gives
    letGo(room);
    if (!giveWay(owner, home, room, lever, victims)) {
        catchOn(home, room, bars, victims);
    }
};

/** Keeps these players where these bars are. */
const catchOn = (home: Home, room: OwnedRoom, bars: LandscapeObject[], victims: Player[]): void => {
    const bounds = around(floorOf(home, room), planeOf(room));
    bars.forEach(bar => home.instance.spawnGameObject(bar));
    const holds = new Map(victims.map(victim => [victim, victim.lock.hold('encounter', { bounds, message: '', logoutMessage: '' })]));
    caught.set(room, { home, bars, holds });
};

const spring = (home: Home, room: OwnedRoom, { object, onEach, sound }: Cage): void => {
    const tiles = floorOf(home, room);
    const corner = tiles.reduce((one, other) => (other.x <= one.x && other.y <= one.y ? other : one));
    const FURNITURE = 10;
    const bars = onEach
        ? tiles.map(tile => ({ ...tile, objectId: object, type: FURNITURE, orientation: (tile.orientation + 2) & 3 }))
        : [{ ...corner, objectId: object, type: FURNITURE, orientation: room.turn }];
    catchOn(home, room, bars, playersOn(home, tiles));
    soundAt(home, corner, sound);
};

/** Asks what is to be done with whoever is in the cage. */
const decide = async (owner: Player, home: Home, room: OwnedRoom, lever: LandscapeObject, { choices }: Cage): Promise<void> => {
    let choice: Choice | undefined;
    const lines = choices.flatMap(([label, what]): [string, DialogueTree] => [label, what ? [execute(() => (choice = what))] : []]);
    await dialogue([owner], [options => lines]);
    if (!choice || homeOf(owner) !== home || !caught.has(room)) {
        return;
    }
    if (choice === 'drop') {
        drop(owner, home, room, lever);
        return;
    }
    pullIt(owner, home, lever);
    const freed = letGo(room);
    if (choice === 'expel') {
        soundAt(home, lever, 'rs:sound/poh_teleport');
        freed.filter(player => player !== owner).forEach(leaveHouse);
    }
};

/** The room and the house of a lever, for who may use it. */
const withLever =
    (use: (player: Player, home: Home, room: OwnedRoom, lever: LandscapeObject) => unknown): objectInteractionActionHandler =>
    async ({ player, object }) => {
        const home = homeOf(player);
        const room = home?.roomOf(object);
        if (!home || !room || player.delayManager.isDelayed()) {
            return;
        }
        if (home.owner !== player) {
            player.sendMessage(NOT_THEIRS);
            return;
        }
        await use(player, home, room, object);
    };

const pull = withLever(async (player, home, room, lever) => {
    const floor = room.pieces.floor;
    if (floor === 'trapdoor') {
        giveWay(player, home, room, lever, playersOn(home, floorOf(home, room)));
        return;
    }
    const cage = CAGES[floor];
    if (!cage) {
        player.sendMessage(NOTHING_TO_WORK);
        return;
    }
    if (!caught.has(room)) {
        pullIt(player, home, lever);
        spring(home, room, cage);
    }
    await decide(player, home, room, lever, cage);
});

/** The name each mode goes by: "Challenge mode is on.", "PvP Challenge mode is on." */
const MODES: [label: string, mode: Mode, name: string][] = [
    ['Challenge mode', 'challenge', 'Challenge mode'],
    ['PvP challenge mode', 'pvp', 'PvP Challenge mode'],
];

const tellAll = (home: Home, ...lines: string[]): void =>
    home.instance.players.forEach(player => lines.forEach(line => player.sendMessage(line)));

const changeMode = withLever(async (player, home) => {
    const throwLever = (): void => {
        player.playAnimation(PULLS);
        activeWorld.playLocationSound(player.position, home.instance.instanceId, LEVER, 1, HEARD);
    };
    if (modeOf(home)) {
        throwLever();
        setMode(home);
        tellAll(home, 'Challenge mode has ended.');
        return;
    }
    if (home.building) {
        player.sendMessage("You can't turn challenge mode on when in building mode.");
        return;
    }
    let chosen: (typeof MODES)[number] | undefined;
    await dialogue([player], [options => MODES.flatMap((mode): [string, DialogueTree] => [mode[0], [execute(() => (chosen = mode))]])]);
    if (!chosen || homeOf(player) !== home || modeOf(home) || home.building) {
        return;
    }
    throwLever();
    setMode(home, chosen[1]);
    const { treasure = 0 } = home.house;
    const prize = treasure ? [`Treasure: ${findItem('rs:coins')!.name} x ${treasure.toLocaleString('en-US')}`] : [];
    tellAll(home, `${chosen[2]} is on.`, ...prize);
});

const levers = piecesOf('throne_room', 'lever').flatMap(({ objects }) => objects);
const on = (options: string, handler: objectInteractionActionHandler) => ({
    type: 'object_interaction' as const,
    objectIds: levers,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:house_lever',
    hooks: [on('pull', pull), on('challenge-mode', changeMode)],
} satisfies ContentPlugin;
