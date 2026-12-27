import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { waitsThere } from '@plugins/quests/waits-there';
import { balloonComesDown } from '@plugins/world/party-room/balloons';
import { MONK } from './stages';

/**
 * The party in the monastery: quest_drunkmonk.rs2, whose writer has the monk's part off one film.
 *
 * UNVERIFIED (CQ-115): the words, the ticks between them, and where the balloons fall and how many. A film of it would settle them.
 */
const DANCE = 866;
const MONK_WITHIN = 5;

interface Beat {
    who: 'omad' | 'player' | 'monk';
    says: string;
    /** Script delays: the first after the words, and one after each time that balloons come down. */
    waits?: number;
    balloons?: number;
}
const PARTY: Beat[] = [
    { who: 'omad', says: 'Party!', waits: 0, balloons: 2 },
    { who: 'player', says: 'Woop!', balloons: 3 },
    { who: 'omad', says: `Let's boogie!`, waits: 2 },
    { who: 'player', says: 'Oh baby!', waits: 2 },
    { who: 'monk', says: 'GO!', waits: 2 },
    { who: 'omad', says: 'Get down!', waits: 2 },
    { who: 'player', says: 'Feel the rhythm!', waits: 2 },
    { who: 'monk', says: 'Dance!', waits: 2 },
    { who: 'omad', says: 'Oh my!', waits: 2 },
    { who: 'player', says: 'Watch me go!', waits: 2 },
    { who: 'monk', says: 'You go!', waits: 2 },
];

const TRIES = 4;
/** The room with the altars, two times in three, and the passage to the door behind it. */
const ROOM: Area = { x: 2603, y: 3207, w: 8, h: 5 };
const PASSAGE: Area = { x: 2605, y: 3212, w: 3, h: 7 };
const within = ({ x, y, w, h }: Area): Position => new Position(randomBetween(x, x + w - 1), randomBetween(y, y + h - 1), 0);

const balloonsComeDown = (player: Player): void => {
    for (let tries = 0; tries < TRIES; tries++) {
        balloonComesDown(player.instance, within(randomBetween(0, 2) > 0 ? ROOM : PASSAGE));
    }
};

/** The nearest one the player can see, chosen anew each time. */
const monkBy = ({ position, instance }: Player): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(position, MONK_WITHIN * 2 + 1, instance.instanceId)
        .filter(npc => npc.key === MONK && npc.exists && !isDying(npc) && hasLineOfSight(position, npc.position, 1, 1, instance))
        .sort((one, other) => one.position.distanceBetween(position) - other.position.distanceBetween(position))[0];

const dances = (dancer: Actor, says: string): void => {
    dancer.playAnimation(DANCE);
    dancer.overhead(says);
};

/** Whether the player was there to its end. */
export const party = async (player: Player, omad: Npc): Promise<boolean> => {
    omad.minds(player, 'any');
    for (const { who, says, waits, balloons = 0 } of PARTY) {
        const dancer = { omad: () => omad, player: () => player, monk: () => monkBy(player) }[who]();
        if (dancer) {
            dances(dancer, says);
        }
        if (waits !== undefined && !(await waitsThere(player, waits))) {
            return false;
        }
        for (let drop = 0; drop < balloons; drop++) {
            balloonsComeDown(player);
            if (!(await waitsThere(player, 0))) {
                return false;
            }
        }
    }
    return true;
};
