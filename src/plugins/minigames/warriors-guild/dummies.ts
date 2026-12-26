import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { type AttackStyle, attackAnimationFor, selectedStyle } from '@plugins/combat/core/attack-styles';
import { swingSoundOf } from '@plugins/combat/core/sounds';
import { holdStunned } from '@plugins/skills/thieving/thieving';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { earnTokens } from './tokens';

/**
 * The dummies' room: seven kinds of dummy, each in its own hole, and each to be struck in its own way (Jagex's manual, article 2626, and
 * the poster on the wall). Their clock is recorded in seven recordings (OSRS 1685, 1688, 1698,
 * 2262, 3138, 3144, 3276).
 */
type Kind = 'accurate' | 'slash' | 'aggressive' | 'controlled' | 'crush' | 'stab' | 'defensive';

type Place = [x: number, y: number, orientation: number];

/** Each kind's object, the hole it comes out of, and where: the 435 cache's map. The controlled one comes out of two at once. */
const DUMMIES: Record<Kind, { dummy: number; hole: number; places: Place[] }> = {
    accurate: { dummy: 15624, hole: 15631, places: [[2856, 3554, 0]] },
    slash: { dummy: 15625, hole: 15632, places: [[2858, 3554, 0]] },
    aggressive: { dummy: 15626, hole: 15633, places: [[2860, 3553, 1]] },
    controlled: {
        dummy: 15627,
        hole: 15634,
        places: [
            [2860, 3551, 1],
            [2855, 3552, 3],
        ],
    },
    crush: { dummy: 15628, hole: 15635, places: [[2859, 3549, 2]] },
    stab: { dummy: 15629, hole: 15636, places: [[2857, 3549, 2]] },
    defensive: { dummy: 15630, hole: 15637, places: [[2855, 3550, 3]] },
};
export const KINDS = Object.keys(DUMMIES) as Kind[];
export const DUMMY_OBJECTS = KINDS.map(kind => `rs:object/${DUMMIES[kind].dummy}`);
export const POSTER = 'rs:object/15656';
export const POSTER_WINDOW = 412;

const Seq = { UP: 4163, DOWN: 4164 };
const Sound = { UP: 'rs:sound/warguild_dummies_up', DOWN: 'rs:sound/warguild_dummies_down' };
/** Where they are heard from, by the animators and not in their own room: so in all seven recordings with them (OSRS 3276 and others). */
const HEARD_AT = new Position(2856, 3536, 0);
const HEARD_WITHIN = 4;
const SOUND_REACHES = 15;

/** It stands for so long, sinks, and is gone a tick later. */
const STANDS = 7;
const SINKS = 1;
/** The second of the controlled pair does so a tick after the first. */
const APART = 1;

/** From where any of them can be seen: fifteen tiles about their room. */
export const SEEN_FROM: Area = { x: 2839, y: 3533, w: 38, h: 38, level: 0 };

/** The turn being played. */
let turn = 0;
/** The turn each player last struck a dummy in. */
const struckIn = new WeakMap<Player, number>();

const anyKind = (): Kind => KINDS[randomBetween(0, KINDS.length - 1)];

const objectAt = (objectId: number, [x, y, orientation]: Place): LandscapeObject => ({
    objectId,
    x,
    y,
    level: 0,
    type: 10,
    orientation,
});

const world = () => activeWorld.globalInstance;
const sounds = (sound: string): void => activeWorld.playLocationSound(HEARD_AT, world().instanceId, sound, 1, SOUND_REACHES, HEARD_WITHIN);

const rises = async (kind: Kind, place: Place): Promise<void> => {
    const dummy = objectAt(DUMMIES[kind].dummy, place);
    await world().replaceGameObject(dummy, objectAt(DUMMIES[kind].hole, place));
    world().animateGameObject(dummy, Seq.UP);
    sounds(Sound.UP);
};

const sinks = async (kind: Kind, place: Place, later: number): Promise<void> => {
    const dummy = objectAt(DUMMIES[kind].dummy, place);
    await activeWorld.ticks(later);
    world().animateGameObject(dummy, Seq.DOWN);
    sounds(Sound.DOWN);
    await activeWorld.ticks(SINKS);
    await world().replaceGameObject(objectAt(DUMMIES[kind].hole, place), dummy);
};

/**
 * One kind up and down again; gives the one to come after it. When that is the same kind it does not sink, but stands for another turn
 * (16 of some 130 changes, twice running among them).
 */
const comesAndGoes = async (kind: Kind): Promise<Kind> => {
    const { places } = DUMMIES[kind];
    turn++;
    await Promise.all(places.map(place => rises(kind, place)));
    await activeWorld.ticks(STANDS);
    let next = anyKind();
    while (next === kind) {
        await activeWorld.ticks(SINKS);
        turn++;
        await activeWorld.ticks(STANDS);
        next = anyKind();
    }
    await Promise.all(places.map((place, nth) => sinks(kind, place, nth * APART)));
    return next;
};

const anybodyNear = (): boolean =>
    activeWorld.playerList.some(
        player => player && !player.hasLeft && player.instance === world() && areaContains(SEEN_FROM, player.position),
    );

/** The dummies take their turns for as long as there is anybody to see them. */
let playing = false;
const play = async (): Promise<void> => {
    if (playing) {
        return;
    }
    playing = true;
    try {
        for (let kind = anyKind(); anybodyNear(); ) {
            kind = await comesAndGoes(kind);
        }
    } catch (error) {
        logger.error("Error in the Warriors' Guild's dummies", error);
    } finally {
        playing = false;
    }
};

export const seesDummies: areaEnterActionHandler = () => {
    void play();
};
export const logsInBeside: playerInitActionHandler = ({ player }) => {
    if (areaContains(SEEN_FROM, player.position)) {
        // They are in the world from the next tick on
        void activeWorld.ticks(1).then(play);
    }
};

/** Whether a blow in this style is the one the dummy wants: one of the three ways to strike, or one of the four stances. */
export const isRightFor = (kind: Kind, { attackType, stance }: Pick<AttackStyle, 'attackType' | 'stance'>): boolean =>
    kind === 'stab' || kind === 'slash' || kind === 'crush' ? attackType === kind : stance === kind;

const EXPERIENCE = 15;
const TOKENS = 2;
/**
 * UNVERIFIED (WG-O2): how long a wrong blow stuns, and its stars, which are 2009scape's and the OSRS wiki's; and its sound, which goes with
 * those stars in 140 of 148 recorded cases, all of them of one recording and none at a dummy (OSRS 801). A film would settle it.
 */
const STUNNED_FOR = 3;
const STARS = { id: 80, height: 124, delay: 0 };
const STUNNED = 'rs:sound/stunned';

/**
 * A blow at a dummy.
 *
 * UNVERIFIED (WG-20, WG-21): the messages, and that one turn's dummy counts once for each player: 2009scape's. A film of 2006-07 of
 * somebody in the room would settle them.
 */
export const hitDummy: objectInteractionActionHandler = ({ player, object }) => {
    const kind = KINDS.find(each => DUMMIES[each].dummy === object.objectId);
    if (!kind) {
        return;
    }
    if (struckIn.get(player) === turn) {
        player.sendMessage('You have already hit a dummy this turn.');
        return;
    }
    const { style } = selectedStyle(player);
    player.playAnimation(attackAnimationFor(player, style));
    const swing = swingSoundOf(player, style);
    if (swing !== undefined) {
        player.playSound(swing);
    }
    if (!isRightFor(kind, style)) {
        player.playGraphics(STARS);
        player.playSound(STUNNED);
        player.sendMessage('You whack the dummy with the wrong attack style.');
        holdStunned(player, STUNNED_FOR);
        return;
    }
    struckIn.set(player, turn);
    player.sendMessage('You whack the dummy successfully!');
    player.skills.addExp('attack', EXPERIENCE);
    earnTokens(player, TOKENS);
};

/** The poster in the front room and the one in the dummies' own. */
export const readPoster: objectInteractionActionHandler = ({ player }) => {
    player.interfaceState.openWidget(POSTER_WINDOW, { slot: 'screen' });
};
