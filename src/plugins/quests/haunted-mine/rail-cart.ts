import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Rail } from './room';

interface Tile {
    x: number;
    y: number;
}

/** A cart on its way along one of the rails of Treus Dayth's room, a tile a tick, to the end that lies the player's way. */
export class RailCart {
    private readonly dx: number;
    private readonly dy: number;
    private readonly end: Tile;
    /** Where it stands once the step it has been given is taken: a tick ahead of the cart. */
    private at: Tile;

    /** `rolling` is the same cart's way of before, when it is called again before it has come to rest. */
    public constructor(
        public readonly npc: Npc,
        rail: Rail,
        towards: Tile,
        rolling?: RailCart,
    ) {
        const { x, y } = rolling?.at ?? npc.position;
        this.at = { x, y };
        this.dx = Math.sign(towards.x - x);
        this.dy = Math.sign(towards.y - y);
        const [endX, endY] = this.dx + this.dy > 0 ? rail.to : rail.from;
        this.end = { x: endX, y: endY };
    }

    /** The tile it rolls onto in the coming tick; none once it is at the end, or past it. */
    public next(): Position | null {
        const left = (this.end.x - this.at.x) * this.dx + (this.end.y - this.at.y) * this.dy;
        return left > 0 ? new Position(this.at.x + this.dx, this.at.y + this.dy, 0) : null;
    }

    public rollsTo({ x, y }: Position): void {
        this.at = { x, y };
        const { walkingQueue } = this.npc;
        walkingQueue.clear();
        walkingQueue.valid = true;
        walkingQueue.forced = true;
        walkingQueue.add(x, y);
    }

    /** Which way it pushes whoever stands before it. */
    public get way(): [dx: number, dy: number] {
        return [this.dx, this.dy];
    }
}
