import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { hasReward } from './rewards';

/** The ways into the Stronghold of Security and out, and up to a floor's start and its treasure room. */
const surface = () => new Position(3081, 3421);
const startOfWar = () => new Position(1859, 5243);
const startOfFamine = () => new Position(2042, 5245);
const startOfPestilence = () => new Position(2123, 5252);
const startOfDeath = () => new Position(2358, 5215);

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

/** The way down from a treasure room, asked about first (IMb-MoHY-lE, 5 November 2006, 3:29). */
const climbDown =
    (to: () => Position): objectInteractionActionHandler =>
    async details => {
        const { player } = details;
        let goes = false;
        const answered = await dialogue(
            [player],
            [
                options =>
                    titled('Are you sure you want to climb down?', [
                        'Yes, I know that it may be dangerous down there!',
                        [
                            execute(() => {
                                goes = true;
                            }),
                        ],
                        `No thanks, I don't want to die!`,
                        [],
                    ]),
            ],
        );
        if (answered && goes) {
            await climb(to, 'You climb down the ladder to the next level.')(details);
        }
    };

export const climbDownToFamine = climbDown(startOfFamine);
export const climbDownToPestilence = climbDown(startOfPestilence);
export const climbDownToDeath = climbDown(startOfDeath);

/**
 * Both of War's ladders: Jagex's guide has the one in the last room lead "back into the light of the world above". The line: TpG5-e4ZdCU,
 * 20 October 2006.
 */
export const climbToSurface = climb(surface, 'You climb up the ladder to the surface.');

/**
 * War's chain and Famine's ropes: "ladders, ropes and chains leading upwards will return you to the start of the current level"
 * (Jagex's guide, 21 October 2006).
 *
 * UNVERIFIED (SOS-9): that the line is this one's. It is said to one at the start of War, who came by some way other than the way out by
 * the Cradle of Life (TpG5-e4ZdCU, 20 October 2006). A film of the chain climbed would settle it.
 */
const TWISTS_AND_WINDS = 'You climb up the ladder which seems to twist and wind in all directions.';
export const climbChain = climb(startOfWar, TWISTS_AND_WINDS);
export const climbRope = climb(startOfFamine, TWISTS_AND_WINDS);

/**
 * The ladders at the lower floors' starts. The line: TpG5-e4ZdCU, 20 October 2006, up from floor to floor.
 *
 * UNVERIFIED (SOS-10): that each leads to the start of the floor above is 2009scape's. A film of one climbed would settle it.
 */
const TO_THE_LEVEL_ABOVE = 'You climb up the ladder to the level above.';
export const climbToWar = climb(startOfWar, TO_THE_LEVEL_ABOVE);
export const climbToFamine = climb(startOfFamine, TO_THE_LEVEL_ABOVE);
export const climbToPestilence = climb(startOfPestilence, TO_THE_LEVEL_ABOVE);

/** Where the way out stands, by the Cradle of Life; the floor's other bone chain leads to its start ("bone ropes", Jagex's guide). */
const OUT = { x: 2350, y: 5215 };

/** The way out: "The bone rope at the end ... will take you back to the surface" (the same). Two lines, a tick apart (MAfWZ7x-cO0, recorded). */
export const climbBoneChain: objectInteractionActionHandler = async details => {
    const { player, position } = details;
    if (position.x !== OUT.x || position.y !== OUT.y) {
        await climb(startOfDeath, TWISTS_AND_WINDS)(details);
        return;
    }
    player.playAnimation(REACH);
    player.sendMessage('You shin up the rope, squeeze through a passage then climb a ladder.');
    await player.delayManager.scriptDelay(0);
    player.teleport(surface());
    player.sendMessage(TWISTS_AND_WINDS);
};

/**
 * The vine by the Box of Health: "will return you to my brother's Catacomb of Famine" (Jagex's guide to the floor).
 *
 * UNVERIFIED (SOS-10): against his guide to the whole, by which every vine leads to its own floor's start, as 2009scape has this one.
 * A film of it climbed would settle it.
 */
export const climbGooCoveredVine = climb(startOfFamine, TWISTS_AND_WINDS);

/** A floor's portal, to its treasure room. */
export interface Portal {
    floor: string;
    /** The combat level that opens it to one who has not been there, where one does. */
    level?: number;
    to: [x: number, y: number];
}

/**
 * For those with "a high enough combat level", or who "have completed this floor already" (Jagex's guide, 21 October 2006). The line
 * is on film (lR35WRKmLxc, 8 July 2006); where it leads is recorded (OSRS).
 *
 * UNVERIFIED (SOS-11): the levels, OSRS's, which has none for the last floor, and the refusal, 2009scape's. A page of 2006 with the numbers, and a film of somebody refused,
 * would settle them.
 */
export const WAR_PORTAL: Portal = { floor: 'war', level: 26, to: [1914, 5222] };
export const FAMINE_PORTAL: Portal = { floor: 'famine', level: 51, to: [2021, 5223] };
export const PESTILENCE_PORTAL: Portal = { floor: 'pestilence', level: 76, to: [2146, 5287] };
export const DEATH_PORTAL: Portal = { floor: 'death', to: [2341, 5219] };

export const usePortal =
    ({ floor, level = Number.POSITIVE_INFINITY, to: [x, y] }: Portal): objectInteractionActionHandler =>
    ({ player }) => {
        if (player.skills.getCombatLevel() < level && !hasReward(player, floor)) {
            player.sendMessage('You are not of sufficient experience to take the shortcut through this level.');
            return;
        }
        player.teleport(new Position(x, y));
        player.sendMessage('You enter the portal to be whisked through to the treasure room.');
    };
