import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, projectileLockOn } from '@engine/world/actor/util';
import { areaContains } from '@engine/world/map/area';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { isPraying } from '@plugins/combat/prayer/prayers';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { directionOf } from '@plugins/skills/agility/shortcut-moves';
import { BY_THE_DOOR, CORNERS, FIRST_CORNER, MIDDLE, ROOM, type Strikes, cornersFrom, whatStrikesAt } from './room';
import { Stage, reach } from './stages';

/**
 * Treus Dayth. He never strikes and never comes near: every five ticks he calls on whatever is nearest his player, a crane, a cart or a
 * pickaxe. When a blow lands on him he may fade and run through the middle of the room to come back somewhere else, calling on his way.
 * hauntedmine_boss_ghost.rs2, on the clock of recording 1768 (t5917 to 6010): three flights, five cranes and ten pickaxes.
 *
 * Each player has their own of him, whom nobody else sees; the cranes and carts are everybody's.
 */
export const DAYTH = 'rs:treus_dayth';
export const FADED = 'rs:ghost:1541';
const CRANE = 'rs:loading_crane';
const CART = 'rs:mine_cart:1544';

/** The quest's own movements in the 435 cache: bossghost_attack, _summon, _fade_in, _fade_out; mining_crane_attack; human_stumble_back_continuous. */
const Seq = { calls: 1435, rises: 1437, fadesIn: 1438, fadesOut: 1439, crane: 1452, stumbles: 1441 };
const Sound = {
    rises: 'rs:sound/bigghost_appear',
    fadesOut: 'rs:sound/bigghost_disappear',
    fadesIn: 'rs:sound/bigghost_reappear',
    crane: 'rs:sound/crane_jaws',
    firstCrane: 'rs:sound/crane_move_and_snap',
    pickaxe: 'rs:sound/pickaxe_attack',
    cartAway: 'rs:sound/cart_away',
    cartHits: 'rs:sound/cart_hit',
} as const;
const PICKAXE = { rises: 308, height: 50, flies: 309, from: 20, perTile: 8 };
const CYCLES = 30;

const EVERY = 5;
/**
 * UNVERIFIED (CQ-104): how often it hurts and how much: one in three, by up to 10, a pickaxe by up to 15. Lost City's, which marks them as
 * guesses. In the recording three of ten pickaxes hurt and none of five cranes, a player in armour of today.
 * Protect from Missiles helps against the pickaxes alone, as it is when they rise: tip.it's page on him of 12 October 2006 ("protect from range
 * helps"), by as much as Lost City has it. Its guide to the quest, of 22 July 2006, still says that no prayer does.
 */
const HURTS_IN = 3;
const MOST = { crane: 10, cart: 10, pickaxe: 15, pickaxeWithPrayer: 10 };
/** As far from the player as a pickaxe rises: the farthest of the ten recorded. */
const PICKAXE_WITHIN = 5;
/** One blow in two has him flee, even one that does nothing (7Y4lFp9fcSk, 12 October 2006, 6:44, as Lost City read it). */
const FLEES_IN = 2;

const RISES_AT = new Position(2788, 4458, 0);
/** His first way out of sight, from where he rose. */
const FIRST_WAY = [
    [2786, 4458],
    [2784, 4458],
    [2782, 4458],
    [2781, 4459],
    [2780, 4460],
] as const;

type Tile = readonly [number, number];

/** A flight, counted from the blow: a waypoint a tick to the middle, a tick there, a waypoint a tick on, and four ticks until he is back. */
interface Flight {
    began: number;
    inward: Tile[];
    outward: readonly Tile[];
    corner: number;
}
const STANDS_IN_MIDDLE = 1;
const BACK_AFTER = 4;
const CALLS_AGAIN = { afterMiddle: 3, onTheWay: 4, onceBack: 4 };

const fights = new WeakMap<Player, Fight>();

/** Whether he is after this player now. */
export const isHauntedBy = (player: Player): boolean => fights.has(player);

const isOnline = (player: Player): boolean => activeWorld.playerOnline(player);

/** On to a tile of his way, two at the most, in the coming tick: through whatever stands there. */
const runsTo = ({ walkingQueue, position }: Npc, [toX, toY]: Tile): void => {
    walkingQueue.clear();
    walkingQueue.valid = true;
    walkingQueue.speed = 'run';
    walkingQueue.forced = true;
    for (let { x, y } = position; x !== toX || y !== toY; ) {
        x += Math.sign(toX - x);
        y += Math.sign(toY - y);
        walkingQueue.add(x, y);
    }
};

class Fight {
    private tick = 0;
    private corner = FIRST_CORNER;
    /** The fifth tick after he came back, of which one is gone as the fight's count begins (t5929 to 5934). */
    private nextCall = EVERY - 1;
    private flight: Flight | null = null;
    private blows: { at: number; most: number }[] = [];
    private carts: { npc: Npc; dx: number; dy: number; tiles: number }[] = [];
    public isOver = false;
    /** Once he has come back the first time: before it a blow has him flee no further. */
    private isOn = false;

    public constructor(
        public readonly player: Player,
        public readonly ghost: Npc,
    ) {}

    public get isFaded(): boolean {
        return this.flight !== null;
    }

    /** A blow of his player's has landed on him. */
    public isStruck(): void {
        if (!this.isOn || this.flight || this.isOver || randomBetween(1, FLEES_IN) !== 1) {
            return;
        }
        const from = CORNERS[this.corner];
        const corners = cornersFrom(this.corner);
        const corner = corners[randomBetween(0, corners.length - 1)];
        this.flight = { began: this.tick, inward: [...from.slice(0, -1).reverse(), MIDDLE], outward: CORNERS[corner], corner };
        this.ghost.playAnimation(Seq.fadesOut);
        this.player.playSound(Sound.fadesOut);
    }

    /** Whoever was at him stands still until they click again (t5945 to 5947, 5995 to 5997), as with anybody who becomes someone else. */
    private losesHim(): void {
        const { player, ghost } = this;
        if (combatStateOf(player).target === ghost) {
            player.interrupt('interaction');
            player.interaction.cancel();
            player.walkingQueue.clear();
        }
    }

    /** What he does on a tick of his flight. */
    private flees({ began, inward, outward, corner }: Flight): void {
        const since = this.tick - began;
        const middle = inward.length;
        const arrives = middle + STANDS_IN_MIDDLE + outward.length;
        const back = arrives + BACK_AFTER;
        if (since === 1) {
            this.ghost.face(null);
            setPhase(this.ghost, FADED);
            this.losesHim();
        }
        if (since <= middle) {
            runsTo(this.ghost, inward[since - 1]);
        } else if (since > middle + STANDS_IN_MIDDLE && since <= arrives) {
            runsTo(this.ghost, outward[since - middle - STANDS_IN_MIDDLE - 1]);
        }
        const isDue = this.tick >= this.nextCall;
        if (since === middle) {
            this.calls();
            this.nextCall = this.tick + CALLS_AGAIN.afterMiddle;
        } else if (since === back) {
            this.ghost.playAnimation(Seq.fadesIn);
            this.player.playSound(Sound.fadesIn);
            this.ghost.face(this.player, false);
            // In the same tick: the call's movement gives way to his coming back
            this.strikes();
            this.nextCall = this.tick + CALLS_AGAIN.onceBack;
        } else if (since > back) {
            setPhase(this.ghost, DAYTH);
            this.corner = corner;
            this.flight = null;
        } else if (isDue && since <= middle - 2) {
            this.calls();
        } else if (isDue && since > middle && since <= back - CALLS_AGAIN.onTheWay) {
            this.calls();
            this.nextCall = this.tick + CALLS_AGAIN.onTheWay;
        }
    }

    private calls(): void {
        this.ghost.playAnimation(Seq.calls);
        this.nextCall = this.tick + EVERY;
        this.strikes();
    }

    private strikes(): void {
        const strikes = whatStrikesAt(this.player.position);
        if (strikes.by === 'crane') {
            this.craneSnaps(strikes.crane);
        } else if (strikes.by === 'cart') {
            this.cartSetsOff(strikes);
        } else {
            this.pickaxeFlies();
        }
    }

    private craneSnaps(at: { x: number; y: number }): void {
        const crane = npcAt(CRANE, at);
        if (crane) {
            crane.playAnimation(Seq.crane);
            crane.face(this.player.position.copy(), false);
            this.player.playSound(Sound.crane);
            this.blows.push({ at: this.tick + 1, most: MOST.crane });
        }
    }

    private cartSetsOff({ rail }: Extract<Strikes, { by: 'cart' }>): void {
        const npc = activeWorld.npcList.find(each => each?.exists && each.key === CART && areaContains(rail.on, each.position));
        if (!npc) {
            return;
        }
        this.player.playSound(Sound.cartAway);
        const { x, y } = npc.position;
        const [dx, dy] = [Math.sign(this.player.position.x - x), Math.sign(this.player.position.y - y)];
        const [toX, toY] = dx + dy > 0 ? rail.to : rail.from;
        this.carts = [...this.carts.filter(cart => cart.npc !== npc), { npc, dx, dy, tiles: Math.abs(toX - x) + Math.abs(toY - y) }];
    }

    private cartRolls(cart: { npc: Npc; dx: number; dy: number; tiles: number }): boolean {
        const { npc, dx, dy } = cart;
        if (cart.tiles-- <= 0 || (!dx && !dy)) {
            return false;
        }
        const next = new Position(npc.position.x + dx, npc.position.y + dy, 0);
        if (this.player.position.equals(next)) {
            this.player.interfaceState.closeAllSlots();
            this.player.walkingQueue.clear();
            this.player.playAnimation({ id: Seq.stumbles, delay: 25 });
            this.player.playSound(Sound.cartHits);
            this.player.exactMove(new Position(next.x + dx, next.y + dy, 0), 45, directionOf(-dx, -dy), false, 25);
            this.blows.push({ at: this.tick, most: MOST.cart });
        }
        npc.walkingQueue.clear();
        npc.walkingQueue.valid = true;
        npc.walkingQueue.forced = true;
        npc.walkingQueue.add(next.x, next.y);
        return true;
    }

    private pickaxeFlies(): void {
        const { player } = this;
        const at = player.position;
        const tiles: Position[] = [];
        for (let dx = -PICKAXE_WITHIN; dx <= PICKAXE_WITHIN; dx++) {
            for (let dy = -PICKAXE_WITHIN; dy <= PICKAXE_WITHIN; dy++) {
                const tile = new Position(at.x + dx, at.y + dy, 0);
                if (
                    (dx || dy) &&
                    areaContains(ROOM, tile) &&
                    canStandAt(player.instance, tile) &&
                    hasLineOfSight(tile, at, 1, 1, player.instance)
                ) {
                    tiles.push(tile);
                }
            }
        }
        if (!tiles.length) {
            return;
        }
        const from = tiles[randomBetween(0, tiles.length - 1)];
        const distance = Math.max(Math.abs(from.x - at.x), Math.abs(from.y - at.y));
        const lands = PICKAXE.from + PICKAXE.perTile * (distance + 1);
        player.instance.playGraphic(from, PICKAXE.rises, PICKAXE.height, 0);
        player.outgoingPackets.sendProjectile(
            from,
            at.x - from.x,
            at.y - from.y,
            PICKAXE.flies,
            0,
            0,
            lands,
            projectileLockOn(player),
            PICKAXE.from,
            0,
            0,
        );
        player.playSound(Sound.pickaxe);
        this.blows.push({
            at: this.tick + 1 + Math.floor(lands / CYCLES),
            most: isPraying(player, 'protect_from_missiles') ? MOST.pickaxeWithPrayer : MOST.pickaxe,
        });
    }

    /** What is on its way lands, though he has fallen meanwhile (t6010); not on somebody who has left the room. */
    private land(): void {
        const now = this.blows.filter(({ at }) => at <= this.tick);
        this.blows = this.blows.filter(({ at }) => at > this.tick);
        for (const { most } of now) {
            if (areaContains(ROOM, this.player.position) && !isDying(this.player)) {
                const damage = randomBetween(1, HURTS_IN) === 1 ? randomBetween(0, most) : 0;
                dealDamage(this.player, { damage, atOnce: true });
            }
        }
    }

    /** From his coming back the first time until one of the two is gone. Each turn of it is what the coming tick shows. */
    public async run(): Promise<void> {
        const { player, ghost } = this;
        this.isOn = true;
        for (;;) {
            await activeWorld.ticks(1);
            this.tick++;
            const isIn = isOnline(player) && !isDying(player) && areaContains(ROOM, player.position);
            if (!isIn && !(isOnline(player) && areaContains(BY_THE_DOOR, player.position))) {
                ghost.despawn();
                break;
            }
            this.carts = this.carts.filter(cart => this.cartRolls(cart));
            this.land();
            if (this.isOver || !ghost.exists || isDying(ghost)) {
                if (!this.blows.length) {
                    break;
                }
                continue;
            }
            if (this.flight) {
                this.flees(this.flight);
            } else if (isIn && this.tick >= this.nextCall) {
                this.calls();
            }
        }
        if (isOnline(player)) {
            player.outgoingPackets.hideHintIcon();
        }
        fights.delete(player);
    }
}

const npcAt = (key: string, { x, y }: { x: number; y: number }): Npc | undefined =>
    activeWorld.npcList.find(each => each?.exists && each.key === key && each.position.x === x && each.position.y === y) ?? undefined;

const at = (x: number, y: number): Position => new Position(x, y, 0);
/** The crane by the crate with the key on it, and its first blow, slower than those to come (t5921 to 5924). */
const FIRST_CRANE = { x: 2787, y: 4451 };

/**
 * He comes: from the click on what he has to say, to his first call. The camera is on him, then draws off over the room; the crane behind the
 * player snaps at them, and he fades and runs. Gives up when the player leaves the world.
 */
export const daythRises = async (player: Player): Promise<void> => {
    const hold = player.lock.hold('cutscene');
    const { outgoingPackets } = player;
    reach(player, Stage.metDayth);
    const ghost = await activeWorld.spawnNpc(DAYTH, RISES_AT.copy(), 'SOUTH', 0, player.personalInstance, { respawn: false });
    /** Goes on so many ticks later, unless they have left the world, and him with them. */
    const stays = async (ticks: number): Promise<void> => {
        await activeWorld.ticks(ticks);
        if (!isOnline(player)) {
            throw new Error('left');
        }
    };
    try {
        ghost.playAnimation(Seq.rises);
        player.playSound(Sound.rises);
        outgoingPackets.snapCameraTo(at(2788, 4454), 400, 0, 100);
        outgoingPackets.turnCameraTowards(at(2788, 4458), 80, 0, 100);
        await stays(2);
        outgoingPackets.turnCameraTowards(at(2788, 4455), 80, 1, 50);
        outgoingPackets.snapCameraTo(at(2782, 4455), 800, 1, 50);
        await stays(2);
        ghost.playAnimation(Seq.calls);
        npcAt(CRANE, FIRST_CRANE)?.playAnimation({ id: Seq.crane, delay: 50 });
        player.playSound(Sound.firstCrane);
        await stays(3);

        outgoingPackets.resetCamera();
        hold.release();
        dealDamage(player, { damage: randomBetween(1, HURTS_IN) === 1 ? randomBetween(0, MOST.crane) : 0, atOnce: true });
        ghost.playAnimation(Seq.fadesOut);
        outgoingPackets.showNpcHintIcon(ghost);
        const fight = new Fight(player, ghost);
        fights.set(player, fight);
        await stays(1);
        setPhase(ghost, FADED);
        for (const tile of FIRST_WAY.slice(0, -1)) {
            runsTo(ghost, tile);
            await stays(1);
        }
        runsTo(ghost, FIRST_WAY[FIRST_WAY.length - 1]);
        ghost.playAnimation(Seq.fadesIn);
        player.playSound(Sound.fadesIn);
        ghost.face(player, false);
        await stays(1);
        setPhase(ghost, DAYTH);
        void fight.run();
    } catch {
        fights.delete(player);
        ghost.despawn();
    } finally {
        hold.release();
    }
};

const fightOf = (ghost: Npc): Fight | undefined => {
    for (const player of activeWorld.playerList) {
        const fight = player && fights.get(player);
        if (fight?.ghost === ghost) {
            return fight;
        }
    }
    return undefined;
};

export const daythIsHit: combatHitActionHandler = ({ target }) => {
    if (isNpc(target) && !isDying(target)) {
        fightOf(target)?.isStruck();
    }
};

const fallsSilent = async (player: Player): Promise<void> => {
    const isDone = evenIfTheyLeave(player, () => reach(player, Stage.beatDayth));
    await activeWorld.ticks(1);
    isDone();
    if (isOnline(player)) {
        await dialogue([player], [text => 'As you make the killing strike, the machinery within the room falls silent.']);
    }
};

/** He falls in the tick the box opens (t6009): nothing here is waited for, or he would stand until it is read. */
export const daythIsBeaten: npcDefeatActionHandler = ({ npc }) => {
    const fight = fightOf(npc);
    if (fight && !fight.isOver) {
        fight.isOver = true;
        void fallsSilent(fight.player);
    }
};

/** Nobody can strike at what is only a shimmer; the client offers no Attack on it, but a spell can be pointed at it. */
setAttackRule('treus-dayth', (_player, target) => (isNpc(target) && target.key === FADED ? "You can't attack this npc." : undefined));
