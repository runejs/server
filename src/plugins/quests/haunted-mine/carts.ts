import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { directionOf } from '@plugins/skills/agility/shortcut-moves';
import { npcsOf, whileWatched } from './while-watched';

/**
 * The four carts that run up and down the mine's second level with nobody at them, and push whoever is on the rails before them.
 * hauntedmine_cart.rs2, with the times of recording 1768: a tile a tick, the first step back the third tick after the last one there
 * (t5126 to 5129), and a push in every tick of the cart's (t5150 to 5167), whose blow, if it has one, is in the same tick.
 */
export const CARTS_LEVEL: Area = { x: 2688, y: 4480, w: 64, h: 64, level: 0 };

type Tile = readonly [x: number, y: number];
/** From one end of the rails to the other. The second was not in the recording's sight: Lost City's. */
export const RAILS: Record<string, readonly [Tile, Tile]> = {
    'rs:mine_cart:1545': [
        [2727, 4491],
        [2727, 4509],
    ],
    'rs:mine_cart:1546': [
        [2697, 4498],
        [2711, 4498],
    ],
    'rs:mine_cart:1547': [
        [2715, 4516],
        [2715, 4530],
    ],
    'rs:mine_cart:1548': [
        [2739, 4528],
        [2739, 4531],
    ],
};
const STANDS_TICKS = 2;

/** human_stumble_back_continuous, of the quest's own movements; Lost City has another, and says itself that Old School has this one. */
const STUMBLE = { id: 1441, delay: 25 };
const PUSH = { from: 25, to: 45 };
const HIT_SOUND = 'rs:sound/cart_hit';
/** One push in two hurts, by 0 to 2: Lost City's. Recorded, ten of twenty-five. */
const HURTS_IN = 2;
const MOST_HURT = 2;

const push = (player: Player, dx: number, dy: number): void => {
    const { x, y, level } = player.position;
    player.interfaceState.closeAllSlots();
    player.walkingQueue.clear();
    player.playAnimation(STUMBLE);
    // Backwards: they see it coming
    player.exactMove(new Position(x + dx, y + dy, level), PUSH.to, directionOf(-dx, -dy), false, PUSH.from);
    if (randomBetween(1, HURTS_IN) === 1) {
        player.playSound(HIT_SOUND);
        dealDamage(player, { damage: randomBetween(0, MOST_HURT), unowned: true, atOnce: true });
    }
};

/** One of the four on its rails. */
class RunningCart {
    private stands = 0;
    private end: Tile;

    public constructor(
        private readonly npc: Npc,
        private readonly rails: readonly [Tile, Tile],
    ) {
        this.end = this.isAt(rails[1]) ? rails[0] : rails[1];
    }

    private isAt([x, y]: Tile): boolean {
        return this.npc.position.x === x && this.npc.position.y === y;
    }

    /** What it does in the coming tick. */
    public tick(players: Player[]): void {
        if (this.stands > 0) {
            this.stands--;
            return;
        }
        if (this.isAt(this.end)) {
            this.end = this.end === this.rails[0] ? this.rails[1] : this.rails[0];
            this.stands = STANDS_TICKS - 1;
            return;
        }
        const { x, y } = this.npc.position;
        const [dx, dy] = [Math.sign(this.end[0] - x), Math.sign(this.end[1] - y)];
        for (const player of players) {
            if (player.position.x === x + dx && player.position.y === y + dy && !player.lock.has('cutscene')) {
                push(player, dx, dy);
            }
        }
        const { walkingQueue } = this.npc;
        walkingQueue.clear();
        walkingQueue.valid = true;
        walkingQueue.forced = true;
        walkingQueue.add(x + dx, y + dy);
    }
}

export const cartsRun = whileWatched(CARTS_LEVEL, () => {
    const carts = npcsOf(Object.keys(RAILS), CARTS_LEVEL).map(npc => new RunningCart(npc, RAILS[npc.key]));
    return players => {
        for (const cart of carts) {
            cart.tick(players);
        }
    };
});
