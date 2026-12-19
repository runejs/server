import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { LandscapeObject } from '@runejs/filestore';
import { claimCount, risenCountOf } from './count-draynor';
import { locShownAs, showLocAs } from './personal-locs';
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
const COFFIN = { objectId: SHUT_COFFIN, x: 3077, y: 9775, level: 0, type: 10, orientation: 3 } as LandscapeObject;
/** 2004scape's loc_change for a coffin opened outside the quest. */
const OPEN_TICKS = 10;

const ARISE_ANIMATION = 3114;
const STEP_OUT_ANIMATION = 3115;
/**
 * The rising, from the tick the coffin is used (the tick after the player reaches it; the recording's lid lifts two
 * ticks after the arrival): each step's tick, and what the player sees then.
 */
const LID_LIFTS = 1;
const COUNT_RISES = 5;
const COFFIN_SHUT = 9;
const COUNT_STEPS_OUT = 10;
const COUNT_ATTACKS = 11;
const COFFIN_SHUTS_AGAIN = 14;
/** Where he rises: the coffin's own tile, his size-2 model lying in it; facing south it lies along the coffin (seen in the client). */
const RISING_AT = new Position(COFFIN.x, COFFIN.y, COFFIN.level);
/** Where he steps out to: the south side of the coffin, the recording's tile east of the player there. */
const STEPS_OUT_TO = [new Position(3078, 9774, 0), new Position(3077, 9774, 0)];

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
        await wait(LID_LIFTS, COUNT_RISES);
        showLocAs(player, COFFIN, null);
        risingCount = await activeWorld.spawnNpc(RISING_COUNT, RISING_AT, 'SOUTH', 0, instance, { respawn: false });
        risingCount.playAnimation(ARISE_ANIMATION);
        await wait(COUNT_RISES, COFFIN_SHUT);
        showLocAs(player, COFFIN, SHUT_COFFIN);
        await wait(COFFIN_SHUT, COUNT_STEPS_OUT);
        risingCount.despawn();
        risingCount = null;
        showLocAs(player, COFFIN, OPEN_COFFIN, COFFIN_SHUTS_AGAIN - COUNT_STEPS_OUT);
        const out = STEPS_OUT_TO.find(tile => !tile.equals(player.position)) ?? STEPS_OUT_TO[0];
        const count = await activeWorld.spawnNpc(COUNT, out, 'WEST', 0, instance, { respawn: false });
        count.playAnimation(STEP_OUT_ANIMATION);
        claimCount(count, player);
        // He swings the tick after he steps out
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

/** 2004scape's stairs.rs2: the manor's stairs down (2616) and the basement's up (2617), no message. */
const BASEMENT_LANDING = new Position(3077, 9771, 0);
const MANOR_LANDING = new Position(3115, 3356, 0);

export const walkDownToBasement: objectInteractionActionHandler = ({ player }) => player.teleport(BASEMENT_LANDING.copy());

export const walkUpToManor: objectInteractionActionHandler = ({ player }) => player.teleport(MANOR_LANDING.copy());
