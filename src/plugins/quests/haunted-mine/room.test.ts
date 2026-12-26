import { readFileSync } from 'fs';
import { join } from 'path';
import type { Npc } from '@engine/world/actor/npc';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { RailCart } from './rail-cart';
import { CRANES, RAILS, whatStrikesAt } from './room';

interface Spawn {
    npc: string;
    spawn_x: number;
    spawn_y: number;
}

/** What strikes in Treus Dayth's room stands where the room says it does: a call on what is not there brings nothing. */
describe("Treus Dayth's room", () => {
    const spawns: Spawn[] = JSON.parse(readFileSync(join(__dirname, '../../../../data/config/npc-spawns/imported/m43_69.json'), 'utf8'));
    const standing = (key: string) => spawns.filter(({ npc }) => npc === key).map(each => new Position(each.spawn_x, each.spawn_y, 0));

    it('has a cart on every rail, and no other', () => {
        const carts = standing('rs:mine_cart:1544');
        expect(carts).toHaveLength(RAILS.length);
        expect(RAILS.map(({ on }) => carts.filter(cart => areaContains(on, cart)).length)).toEqual(RAILS.map(() => 1));
    });

    it('has every cart rest where recording 1768 has it, t5884 to 5899', () => {
        const rests = [
            [2783, 4453],
            [2785, 4452],
            [2791, 4452],
            [2793, 4454],
            [2795, 4462],
        ];
        const ends = RAILS.map(({ to }) => to.join());
        expect(rests.filter(rest => !ends.includes(rest.join()))).toEqual([]);
    });

    it('has its cranes', () => {
        const cranes = standing('rs:loading_crane').map(({ x, y }) => `${x},${y}`);
        expect(cranes.sort()).toEqual(CRANES.map(({ x, y }) => `${x},${y}`).sort());
    });

    it('has a cart for whoever stands on a rail, wherever on it', () => {
        for (const { on } of RAILS) {
            for (let x = on.x; x < on.x + on.w; x++) {
                for (let y = on.y; y < on.y + on.h; y++) {
                    expect(whatStrikesAt(new Position(x, y, 0)).by).toBe('cart');
                }
            }
        }
    });

    /** A cart whose steps are taken a tick after they are given, as the world's are. */
    const cartAt = (x: number, y: number) => {
        let given: Position | null = null;
        const npc = {
            position: new Position(x, y, 0),
            walkingQueue: { clear: () => (given = null), add: (toX: number, toY: number) => (given = new Position(toX, toY, 0)) },
        };
        const tick = () => {
            npc.position = given ?? npc.position;
            given = null;
        };
        return { npc: npc as unknown as Npc, tick, where: () => [npc.position.x, npc.position.y] };
    };
    const rolls = (cart: RailCart): void => {
        const next = cart.next();
        if (next) {
            cart.rollsTo(next);
        }
    };

    it('has a cart come to rest at the end of its rail, though it is called again on its way', () => {
        for (const rail of RAILS) {
            const { npc, tick, where } = cartAt(rail.from[0], rail.from[1]);
            const player = new Position(rail.to[0], rail.to[1], 0);
            let cart = new RailCart(npc, rail, player);
            for (let turn = 0; turn < 30; turn++) {
                tick();
                rolls(cart);
                // Called again as it rolls, some ticks running
                if (turn > 0 && turn < 8 && turn % 3 === 0) {
                    cart = new RailCart(npc, rail, player, cart);
                }
            }
            expect(where()).toEqual([...rail.to]);
        }
    });

    it('has it called back from where it is about to be', () => {
        const rail = RAILS[RAILS.length - 1];
        const { npc, tick, where } = cartAt(rail.from[0], rail.from[1]);
        const away = new RailCart(npc, rail, new Position(rail.to[0], rail.to[1], 0));
        for (let turn = 0; turn < 5; turn++) {
            tick();
            rolls(away);
        }
        const back = new RailCart(npc, rail, new Position(rail.from[0], rail.from[1], 0), away);
        for (let turn = 0; turn < 20; turn++) {
            tick();
            rolls(back);
        }
        expect(where()).toEqual([...rail.from]);
    });
});
