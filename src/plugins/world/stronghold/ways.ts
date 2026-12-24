import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { hasReward } from './rewards';

/** The ways into the Stronghold of Security and out, and up to a floor's start and its treasure room. */
const surface = () => new Position(3081, 3421);
const startOfWar = () => new Position(1859, 5243);

/** human_reachforladder, which is seen on the way down as well (OSRS, recorded). */
const REACH = 828;

/** The hole in the Barbarian Village (MAfWZ7x-cO0, 23 April 2007): no reach, and the box is up as they stand below (OSRS, recorded). */
export const squeezeIn: objectInteractionActionHandler = async ({ player }) => {
    player.teleport(startOfWar());
    await dialogue(
        [player],
        [text => 'You squeeze through the hole and find a ladder a few feet down leading into the Stronghold of Security.'],
    );
};

const climb =
    (to: () => Position, line: string): objectInteractionActionHandler =>
    async ({ player }) => {
        player.playAnimation(REACH);
        await player.delayManager.scriptDelay(0);
        player.teleport(to());
        player.sendMessage(line);
    };

/**
 * Both of War's ladders: Jagex's guide has the one in the last room lead "back into the light of the world above". The line: TpG5-e4ZdCU,
 * 20 October 2006.
 */
export const climbToSurface = climb(surface, 'You climb up the ladder to the surface.');

/**
 * "Climb the spiked chains to return to the start of the level" (Jagex's guide).
 *
 * UNVERIFIED (SOS-9): that the line is this one's. It is said to one at the start of War, who came by some way other than the way out by
 * the Cradle of Life (TpG5-e4ZdCU, 20 October 2006). A film of the chain climbed would settle it.
 */
export const climbChain = climb(startOfWar, 'You climb up the ladder which seems to twist and wind in all directions.');

/** A floor's portal, to its treasure room. */
export interface Portal {
    floor: string;
    /** The combat level that opens it to one who has not been there. */
    level: number;
    to: [x: number, y: number];
}

/**
 * For those with "a high enough combat level", or who "have completed this floor already" (Jagex's guide, 21 October 2006). The line
 * is on film (lR35WRKmLxc, 8 July 2006); where it leads is recorded (OSRS).
 *
 * UNVERIFIED (SOS-11): the level, OSRS's, and the refusal, 2009scape's. A page of 2006 with the numbers, and a film of somebody refused,
 * would settle them.
 */
export const WAR_PORTAL: Portal = { floor: 'war', level: 26, to: [1914, 5222] };

export const usePortal =
    ({ floor, level, to: [x, y] }: Portal): objectInteractionActionHandler =>
    ({ player }) => {
        if (player.skills.getCombatLevel() < level && !hasReward(player, floor)) {
            player.sendMessage('You are not of sufficient experience to take the shortcut through this level.');
            return;
        }
        player.teleport(new Position(x, y));
        player.sendMessage('You enter the portal to be whisked through to the treasure room.');
    };
