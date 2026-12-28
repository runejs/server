import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';
import { endsAt } from '@plugins/skills/agility/held';
import { Glide, keepsFooting, onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { BENT_FOR, bentBars, holdsAna } from './stages';

/**
 * Out of the cell and out of the camp, as the remake has it: through the window, over the rock, up the cliff behind the hut and down outside. The words are
 * Old School's; the rest is in the cache. A movement of its own hangs on each of them, by Jagex's names (tourtrap_qip_...), and how far each carries fits the
 * map to a few units: the climb goes one tile and 236 up, where the cliff's edge lies one tile on and 237 higher; the drop 1.2 tiles and 250 down, where it
 * is 270.
 *
 * UNVERIFIED (MF-201 o): what is ours in it: the odds, which are Lost City's of the old rocks, the hurt, in which tick the window's sounds come, and that the dusting off follows on the drop, which ends on one knee where it begins seated. A film
 * of somebody caught after 30 October 2006 would settle them.
 */
export const WINDOW = 2679;
export const ROCK = 18871;
export const CLIFF = { up: 18923, down: 18924 };
const Movement = {
    bends: 5037,
    escapes: 5038,
    scrabbles: 5041,
    scrabblesAndTrips: 5042,
    climbs: 5039,
    climbsBadly: 5043,
    drops: 5040,
    dustsOff: 5056,
};
/** As many ticks as it is long, thirty of the client's cycles to each. */
const lasts = (cycles: number): number => Math.ceil(cycles / 30);
const CYCLES = 30;

const IN_CELL = new Position(3284, 3034, 0);
const UNDER_WINDOW = new Position(3283, 3034, 0);
const BEFORE_ROCK = new Position(3282, 3037, 0);
const BEHIND_ROCK = new Position(3279, 3037, 0);
const ON_EDGE = new Position(3278, 3037, 0);
const ON_CLIFF = new Position(3277, 3037, 0);
const TOP_OUTSIDE = new Position(3273, 3039, 0);
const FALLS_TO = new Position(3272, 3039, 0);
const OUTSIDE = new Position(3269, 3039, 0);

const pause = (ticks: number): Promise<void> => activeWorld.ticks(ticks);
const FOOTING = [150, 250] as const;
const TRIP_HURTS = [1, 4] as const;

export const bendsBars = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const isInside = player.position.x >= IN_CELL.x;
    if (!(await walkUpTo(player, isInside ? IN_CELL : UNDER_WINDOW))) {
        return;
    }
    await onObstacle(player, async () => {
        player.face((isInside ? UNDER_WINDOW : IN_CELL).copy());
        player.playAnimation(Movement.bends);
        player.playSound('rs:sound/tt_bend_bars');
        await pause(lasts(187));
        bentBars.set(player, BENT_FOR);
        player.sendMessage('You bend the bars back.');
    });
};
/** From the bars to the ground outside: the feet are over the sill from cycle 60 to 80 (rune-js-cutscenes, out of the movement). */
const SQUEEZES = { from: 30, to: 88 };
export const escapes = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const goesOut = player.position.x >= IN_CELL.x;
    if (goesOut && holdsAna(player)) {
        await dialogue(
            [player, { npc: 'rs:ana:4982', key: 'ana', name: 'Ana (in a Barrel)' }],
            [
                text => `You'll never get Ana (in a barrel) through the window. The barrel is just too big.`,
                ana => [Mood.angry, `Don't even think for one minute... you're gonna get me through that window!`],
            ],
        );
        return;
    }
    if (!(await walkUpTo(player, goesOut ? IN_CELL : UNDER_WINDOW))) {
        return;
    }
    await onObstacle(player, async () => {
        const to = goesOut ? UNDER_WINDOW : IN_CELL;
        player.sendMessage('You prepare to squeeze through the bars.');
        player.face(to.copy());
        await pause(1);
        player.playAnimation(Movement.escapes);
        player.playSound('rs:sound/tt_squeeze_out');
        player.exactMove(to.copy(), SQUEEZES.to, goesOut ? Glide.WEST : Glide.EAST, false, SQUEEZES.from);
        await pause(lasts(110));
    });
};

const trips = (player: Player): void => {
    player.sendMessage('You scrape your hands and knees as you climb up.');
    dealDamage(player, { damage: randomBetween(...TRIP_HURTS), atOnce: true });
};
/** The scrabble of 260 cycles, and with it, if one trips at the end, a fall on the knees. */
const SCRABBLES = { from: 15, to: 250 };
/** Its thud comes eleven cycles in, and they are on their knees at 270 (rune-js-music, out of the movement). */
const TRIP_HEARD = 259;
export const climbsRock = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const goesOut = player.position.x > BEHIND_ROCK.x + 1;
    const [from, to] = goesOut ? [BEFORE_ROCK, BEHIND_ROCK] : [BEHIND_ROCK, BEFORE_ROCK];
    if (!(await walkUpTo(player, from))) {
        return;
    }
    const isSure = keepsFooting(player, ...FOOTING);
    await onObstacle(player, async () => {
        player.face(to.copy());
        await pause(1);
        player.playAnimation(isSure ? Movement.scrabbles : Movement.scrabblesAndTrips);
        if (!isSure) {
            player.playSound('rs:sound/tt_fall_back', 1, TRIP_HEARD);
        }
        player.exactMove(to.copy(), SCRABBLES.to, goesOut ? Glide.WEST : Glide.EAST, false, SCRABBLES.from);
        await pause(Math.ceil(SCRABBLES.to / CYCLES));
        if (!isSure) {
            trips(player);
            await pause(lasts(337) - Math.ceil(SCRABBLES.to / CYCLES));
        }
    });
};

export const climbsCliff = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await walkUpTo(player, BEHIND_ROCK))) {
        return;
    }
    const isSure = keepsFooting(player, ...FOOTING);
    await onObstacle(player, async () => {
        player.face(ON_EDGE.copy());
        await pause(1);
        player.playAnimation(isSure ? Movement.climbs : Movement.climbsBadly);
        // The movement carries them to the edge, and holds its last picture until they stand there: the bad climb's comes at its cycle 288
        await pause(lasts(isSure ? 208 : 288));
        player.playAnimation(null);
        player.appearAt(ON_EDGE.copy());
        await pause(1);
        await walkOverTo(player, ON_CLIFF);
    });
};
export const dropsDown = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await walkUpTo(player, TOP_OUTSIDE))) {
        return;
    }
    // Down the last of the slope nobody else walks: whoever left the world there would come back to where no click leads off
    await endsAt(player, OUTSIDE, async () => {
        player.face(FALLS_TO.copy());
        await pause(1);
        player.playAnimation(Movement.drops);
        await pause(lasts(92) - 1);
        player.appearAt(FALLS_TO.copy());
        player.playAnimation(Movement.dustsOff);
        await pause(lasts(154));
        await walkOverTo(player, OUTSIDE);
    });
};
