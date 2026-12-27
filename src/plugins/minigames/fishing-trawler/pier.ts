import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { gangplankHooks } from '@plugins/travel/ship';
import { logger } from '@runejs/common';
import { isAtThePier } from './places';
import { Trip } from './trip';

/**
 * At the pier of Port Khazard: "Once the first person steps aboard you have one minute for the rest of the team to board before the boat leaves the port" (Jagex's manual,
 * article 1980). Whoever boards while the boat is out waits for it, and the minute begins as it is back.
 */
const WAITS = 100;

let waits = false;
const aboard = (): Player[] => activeWorld.playerList.filter(player => player?.inWorld && isAtThePier(player)) as Player[];

const waitForTheCrew = async (): Promise<void> => {
    if (waits) {
        return;
    }
    waits = true;
    try {
        let left = WAITS;
        while (aboard().length > 0) {
            await activeWorld.ticks(1);
            left = Trip.underWay ? WAITS : left - 1;
            const crew = aboard();
            if (left <= 0 && crew.length > 0) {
                Trip.start(crew);
                left = WAITS;
            }
        }
    } finally {
        waits = false;
    }
};

const boarded = (player: Player): void => {
    if (Trip.underWay) {
        player.sendMessage('There is already someone on a fishing trip!');
    }
    void waitForTheCrew().catch(error => logger.error(error));
};

/** Both planks of the way on lead west, and the one back east. */
export const planks = gangplankHooks([
    { object: 'rs:object/2178', boarding: true, quiet: true, turned: true, crossed: boarded },
    { object: 'rs:object/2179', boarding: false },
]);
