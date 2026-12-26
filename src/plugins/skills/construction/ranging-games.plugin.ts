import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type ProjectileProfile, THROWN } from '@engine/config/projectile-profiles';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { ammunitionFor, projectileOf, spendAmmunition } from '@plugins/combat/core/ammunition';
import { attackAnimationFor, selectedStyle } from '@plugins/combat/core/attack-styles';
import { ARROW } from '@plugins/combat/core/projectiles';
import { playFightSound, swingSoundOf } from '@plugins/combat/core/sounds';
import { isRangedWeapon, isThrownWeapon, wieldedWeapon } from '@plugins/combat/core/weapons';
import type { LandscapeObject } from '@runejs/filestore';
import { type Home, homeOf } from './home';
import type { OwnedRoom } from './owned-house';
import { endGame, offerPrize } from './prizes';
import { MOST_PLAYERS, type RangingGame, SHOTS, type Tally, scoreOf, winnersOf } from './ranging';
import { watchHouses } from './visits';

/**
 * The hoop and stick, the dartboard and the archery target of a games room: shot at from where one stands, a shot a click, with the board of who has scored
 * what over the game. All of it to the tick as recorded (OSRS, rsprox 2752 to 2760, 200 shots): the throw, what flies and how, the hit or the miss a tile
 * aside, the sounds, the words and the experience.
 */
interface Kind {
    /** As it stands with a hoop or a shaft in it. */
    struck: number;
    /** Ticks from the throw to the score, and to the next throw. */
    lands: number;
    again: number;
    flight: ProjectileProfile;
    /** The heights a miss may end at. */
    missed: number[];
    sounds: { hit: number; miss: number };
    experience: number;
}
/** poh_dart_land and poh_dart_miss, for the arrows too. */
const SHAFTS = { hit: 943, miss: 944 };
const KINDS: Record<RangingGame, Kind> = {
    hoop_and_stick: {
        struck: 13399,
        lands: 2,
        again: 3,
        flight: { startHeight: 0, endHeight: 0, delay: 0, slope: 2, length: 30, offset: 128, step: 0 },
        missed: [0],
        // poh_stick_on_hoop and poh_hoop_misses
        sounds: { hit: 976, miss: 951 },
        experience: 2.5,
    },
    dartboard: {
        struck: 13401,
        lands: 2,
        again: 3,
        flight: { ...THROWN, slope: 2, offset: 105 },
        missed: [33, 38],
        sounds: SHAFTS,
        experience: 7.5,
    },
    archery_target: {
        struck: 13403,
        lands: 3,
        again: 4,
        flight: { ...ARROW, endHeight: 17, slope: 2 },
        missed: [21],
        sounds: SHAFTS,
        experience: 10,
    },
};
const gameAt = new Map<number, RangingGame>([
    [13398, 'hoop_and_stick'],
    [13399, 'hoop_and_stick'],
    [13400, 'dartboard'],
    [13401, 'dartboard'],
    [13402, 'archery_target'],
    [13403, 'archery_target'],
]);

/** human_throw_hoop1 and human_throw_hoop2, thrown, and poh_hoop_projectile */
const Hoop = { SWING: 3602, SWING_DELAY: 4, LET_GO: 3603, SOUND: 2708, FLIES: 612 };

/** From as far as anybody has been seen to throw. */
const FARTHEST = 10;
const HEARD = 5;
const SEEN_FROM = 31;
/** How long a hoop or a shaft stays in it, and the board after a win. */
const STAYS_TICKS = 4;
const BOARD_TICKS = 21;

const BOARD = 401;
const Child = { NAMES: 6, SHOTS: 10, SCORES: 14, WINNERS: 18, LAST: 22 };

interface Shooting {
    tallies: Map<Player, Tally>;
    over: boolean;
}
const shootings = new WeakMap<OwnedRoom, Shooting>();
/** The tick somebody may shoot again. */
const ready = new WeakMap<Player, number>();
/** The last shot to have hit in a room, whose hoop or shaft is there now. */
const lastHit = new WeakMap<OwnedRoom, symbol>();

const showBoard = ({ tallies }: Shooting, last: string): void => {
    const rows = [...tallies];
    const winners = winnersOf(tallies);
    for (const [viewer] of rows) {
        const write = (child: number, text: string): void => viewer.outgoingPackets.updateWidgetString(BOARD, child, text);
        for (let row = 0; row < MOST_PLAYERS; row++) {
            const [player, tally] = rows[row] ?? [];
            write(Child.NAMES + row, player?.displayName ?? '');
            write(Child.SHOTS + row, tally ? `${tally.shots}` : '');
            write(Child.SCORES + row, tally ? `${tally.score}` : '');
            write(Child.WINNERS + row, player && winners.includes(player) ? 'Winner!' : '');
        }
        write(Child.LAST, last);
        viewer.interfaceState.openScreenOverlayWidget(BOARD);
    }
};
const hideBoard = (player: Player): void => player.interfaceState.closeScreenOverlayWidget(BOARD);

/** Everybody has had their shots: the best of them has won, or some together, whom no prize goes to. */
const settle = (home: Home, game: RangingGame, shooting: Shooting): void => {
    const winners = winnersOf(shooting.tallies);
    if (winners.length === 0 || shooting.over) {
        return;
    }
    shooting.over = true;
    // UNVERIFIED (MF-157): that nobody has the key when two are equal, and the prize waits. Recorded are two winners without a prize on the game
    endGame(home, game, winners.length === 1 ? winners[0] : undefined);
    void schedule(BOARD_TICKS).then(() => {
        for (const player of shooting.tallies.keys()) {
            const room = homeOf(player)?.roomOf(player.position);
            const now = room && shootings.get(room);
            if (!now || now === shooting || !now.tallies.has(player)) {
                hideBoard(player);
            }
        }
    });
};

const leaves = (player: Player): void => {
    hideBoard(player);
    const home = homeOf(player);
    for (const room of home?.house.rooms ?? []) {
        const shooting = shootings.get(room);
        if (home && shooting?.tallies.delete(player)) {
            settle(home, room.pieces.ranging_game as RangingGame, shooting);
        }
    }
};
watchHouses({
    out: leaves,
    ownerOut: home => home.house.rooms.forEach(room => shootings.delete(room)),
    anew: owner => {
        homeOf(owner)?.house.rooms.forEach(room => shootings.delete(room));
        hideBoard(owner);
    },
});

const heardAt = (player: Player, sound: number): void =>
    activeWorld.playLocationSound(player.position, player.instance.instanceId, sound, 1, HEARD);

/** To the thing itself, or for a miss a tile to one side of it. */
const fly = (player: Player, { x, y }: LandscapeObject, graphic: number, { flight, missed }: Kind, hits: boolean): void => {
    const from = player.position;
    const aside = hits ? 0 : random() < 0.5 ? 1 : -1;
    const along = Math.abs(y - from.y) >= Math.abs(x - from.x);
    const [dx, dy] = [x - from.x + (along ? aside : 0), y - from.y + (along ? 0 : aside)];
    const distance = Math.max(Math.abs(x - from.x), Math.abs(y - from.y));
    const height = hits ? flight.endHeight : missed[Math.floor(random() * missed.length)];
    const lands = flight.delay + flight.length + distance * flight.step;
    for (const viewer of activeWorld.findNearbyPlayers(from, SEEN_FROM, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            dx,
            dy,
            graphic,
            flight.startHeight,
            height,
            lands,
            0,
            flight.delay,
            flight.slope as number,
            flight.offset,
        );
    }
};

/** The hoop or the shaft in it, for four ticks after the last that hit. */
const stick = (home: Home, room: OwnedRoom, object: LandscapeObject, struck: number): void => {
    const spot = home.spotAt(object);
    const standing = home.standingOn(object);
    if (!spot || !standing) {
        return;
    }
    const mine = Symbol('hit');
    lastHit.set(room, mine);
    if (standing.objectId !== struck) {
        home.swap(standing, struck);
    }
    void schedule(STAYS_TICKS).then(() => {
        if (lastHit.get(room) === mine) {
            home.showSpot(room, spot);
        }
    });
};

/** Lets fly with what the game takes, at once or a tick later, or says what is missing. */
const lets = (player: Player, game: RangingGame): ((object: LandscapeObject, hits: boolean) => void) | null => {
    if (game === 'hoop_and_stick') {
        return (object, hits) => {
            player.playAnimation({ id: Hoop.SWING, delay: Hoop.SWING_DELAY });
            heardAt(player, Hoop.SOUND);
            void schedule(1).then(() => {
                player.playAnimation(Hoop.LET_GO);
                fly(player, object, Hoop.FLIES, KINDS[game], hits);
            });
        };
    }
    const weapon = wieldedWeapon(player);
    const thrown = isThrownWeapon(weapon);
    if (game === 'dartboard' && !thrown) {
        player.sendMessage('You must wield a thrown weapon.');
        return null;
    }
    if (!weapon || (game === 'archery_target' && (thrown || !isRangedWeapon(weapon)))) {
        // UNVERIFIED (MF-157): ours
        player.sendMessage('You need a bow or a crossbow to shoot at the target.');
        return null;
    }
    const ammunition = ammunitionFor(player, weapon);
    if (!ammunition) {
        return null;
    }
    return (object, hits) => {
        const { style } = selectedStyle(player);
        player.playAnimation(attackAnimationFor(player, style));
        playFightSound([player], swingSoundOf(player, style));
        fly(player, object, projectileOf(ammunition).travel, KINDS[game], hits);
        spendAmmunition(player, ammunition);
    };
};

const shoot: objectInteractionActionHandler = async ({ player, object }) => {
    const home = homeOf(player);
    const room = home?.roomOf(object);
    const game = gameAt.get(object.objectId)!;
    const now = player.tickQueue.currentTick;
    if (!home || !room || now < (ready.get(player) ?? 0)) {
        return;
    }
    if (home.building) {
        player.sendMessage('You cannot start a game while in building mode.');
        return;
    }
    let shooting = shootings.get(room);
    if (!shooting || shooting.over) {
        shooting = { tallies: new Map(), over: false };
    }
    const tally = shooting.tallies.get(player) ?? { shots: 0, score: 0 };
    if (tally.shots === SHOTS) {
        player.sendMessage("You've had your ten shots. You should wait for the other players to finish.");
        return;
    }
    if (tally.shots === 0 && shooting.tallies.size === MOST_PLAYERS) {
        // UNVERIFIED (MF-157): ours; the board has no fifth column
        player.sendMessage('There are already four players in this game.');
        return;
    }
    const letsFly = lets(player, game);
    if (!letsFly) {
        return;
    }
    const kind = KINDS[game];
    const scored = scoreOf(game, player.skills.getLevel('ranged'));
    shootings.set(room, shooting);
    shooting.tallies.set(player, tally);
    ready.set(player, now + kind.again);
    tally.shots++;
    player.walkingQueue.clear();
    player.face(new Position(object.x, object.y, object.level));
    letsFly(object, scored > 0);
    await schedule(kind.lands);
    if (homeOf(player) !== home || shootings.get(room) !== shooting) {
        return;
    }
    tally.score += scored;
    heardAt(player, scored > 0 ? kind.sounds.hit : kind.sounds.miss);
    if (scored > 0) {
        stick(home, room, object, kind.struck);
        player.skills.addExp('ranged', kind.experience);
    }
    if (tally.shots === 1) {
        await offerPrize(player, home, game);
    }
    settle(home, game, shooting);
    showBoard(shooting, scored > 0 ? `You scored ${scored}` : 'You missed');
};

export default {
    pluginId: 'rs:house_ranging_games',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [...gameAt.keys()],
            options: ['hoop', 'throw-at', 'shoot-at'],
            walkTo: true,
            approachRange: FARTHEST,
            arriveDelay: false,
            handler: shoot,
        },
    ],
} satisfies ContentPlugin;
