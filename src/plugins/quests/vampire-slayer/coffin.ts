import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import { locShownAs, showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { claimCount, risenCountOf } from './count-draynor';
import { COUNT, RISING_COUNT, underWay } from './stages';

/**
 * Count Draynor's coffin in Draynor Manor's basement, and the stairs down to it. Opening it while the quest is under
 * way raises the Count, as recording 3275 (rune-js-research) shows it after the 2006 rework, tick for tick: the lid
 * lifts (11208, which plays its own 3113), the Count rises out of it (3154, the Count in his coffin, arising with
 * 3114; the coffin gone meanwhile), the coffin is back shut, and the Count steps out beside it (757, with 3115) as it
 * stands open, and fights. No camera moves and the player is not held. It all happens for the player alone: the
 * coffin's forms and both Counts are in their personal instance. Otherwise the coffin just opens, for 2004scape's 10
 * ticks; inside there is only a pillow.
 */
export const SHUT_COFFIN = 2614;
export const OPEN_COFFIN = 2615;
export const LIFTING_LID = 11208;
/** Heard as the lid lifts: a film of 30 September 2006 (JmlR1NcDkGI, 2:56.7) with the game's own sound, matched to it by its waveform. */
const LID_SOUND = 'rs:sound/coffin_open';
const COFFIN = { objectId: SHUT_COFFIN, x: 3077, y: 9775, level: 0, type: 10, orientation: 3 } as LandscapeObject;
/**
 * A coffin opened outside the quest just stands open, without a word, on a video uploaded 21 October 2006 (LfUTWKG5Ey4,
 * from 2:26): still so 14 seconds on, some 23 ticks, when the player leaves. Lost City's and 2004scape's 10 is too short.
 */
// UNVERIFIED (CQ-27): the video gives only a least time; this is how long the coffin stands open after the Count rises from
// it (COFFIN_SHUTS). A video that shows it shut again off the quest would settle it.
const OPEN_TICKS = 55;

const ARISE_ANIMATION = 3114;
const STEP_OUT_ANIMATION = 3115;
/**
 * The rising, from the tick the coffin is used (the tick after the player reaches it; the recording's lid lifts two
 * ticks after the arrival): each step's tick, and what the player sees then.
 */
const LID_LIFTS = 1;
const COUNT_RISES = 5;
const COUNT_STEPS_OUT = 10;
const COUNT_ATTACKS = 11;
/**
 * The coffin is never seen shut while he rises, and stays open some 55 ticks from the lid's lifting, on videos of 10
 * September and 28 November 2006 (tNKmQDNKR3Y, 0:10 to 0:44; 67aR5-_INcU, 1:11 to 1:43). OSRS's recording shuts it for a
 * tick before he steps out, and for good four ticks after.
 */
const COFFIN_SHUTS = LID_LIFTS + 55;
/** Where he rises: the coffin's own tile, his size-2 model lying in it; facing south it lies along the coffin (seen in the client). */
const RISING_AT = new Position(COFFIN.x, COFFIN.y, COFFIN.level);
/**
 * Where he steps out to: always this one of the two tiles at the coffin's foot, though the player stand on it. On film (67aR5-_INcU, 28
 * November 2006, 1:15 to 1:17) he is then not seen for a second, as the client draws only one of two on a tile, till he steps off them to
 * the side and strikes; and he stands beside a player on the other tile (tNKmQDNKR3Y, 10 September 2006, 0:14). OSRS's recording has him on the other
 * with the player on this one.
 */
const STEPS_OUT_TO = new Position(3077, 9774, 0);

/** The players whose Count is rising now, so a second click does not raise another. */
const rising = new WeakSet<Player>();

const wait = async (from: number, to: number): Promise<void> => activeWorld.ticks(to - from);

const riseFromTheCoffin = async (player: Player): Promise<void> => {
    rising.add(player);
    const instance = player.personalInstance;
    let risingCount: Npc | null = null;
    try {
        await wait(0, LID_LIFTS);
        showLocAs(player, COFFIN, LIFTING_LID);
        player.playSound(LID_SOUND);
        await wait(LID_LIFTS, COUNT_RISES);
        showLocAs(player, COFFIN, null);
        risingCount = await activeWorld.spawnNpc(RISING_COUNT, RISING_AT, 'SOUTH', 0, instance, { respawn: false });
        risingCount.playAnimation(ARISE_ANIMATION);
        await wait(COUNT_RISES, COUNT_STEPS_OUT);
        risingCount.despawn();
        risingCount = null;
        showLocAs(player, COFFIN, OPEN_COFFIN, COFFIN_SHUTS - COUNT_STEPS_OUT);
        const count = await activeWorld.spawnNpc(COUNT, STEPS_OUT_TO, 'WEST', 0, instance, { respawn: false });
        count.playAnimation(STEP_OUT_ANIMATION);
        claimCount(count, player);
        // He turns on them the tick after he steps out: strikes from beside them, or steps off their tile and strikes the tick after that
        await wait(COUNT_STEPS_OUT, COUNT_ATTACKS);
        if (count.exists) {
            turnOn(count, player);
        }
    } finally {
        if (risingCount?.exists) {
            risingCount.despawn();
        }
        rising.delete(player);
    }
};

export const openCoffin: objectInteractionActionHandler = ({ player }) => {
    if (!underWay(player)) {
        showLocAs(player, COFFIN, OPEN_COFFIN, OPEN_TICKS);
        return;
    }
    if (rising.has(player) || risenCountOf(player) || locShownAs(player, COFFIN) !== SHUT_COFFIN) {
        return;
    }
    void riseFromTheCoffin(player);
};

export const closeCoffin: objectInteractionActionHandler = ({ player }) => showLocAs(player, COFFIN, SHUT_COFFIN);

export const searchCoffin: objectInteractionActionHandler = ({ player }) => {
    dialogue([player], [text => `There's only a pillow in here...`]);
};
