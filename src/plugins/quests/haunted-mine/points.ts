import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Direction } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { GLOWING_FUNGUS, type MineState, stateOf, update } from './stages';

/**
 * The mine's points: eight levers, the board that shows them, and the cart they send the fungus on its way in. hauntedmine_points.rs2 and
 * hauntedmine_fungus.rs2; the levers (t5266 to 5319) and the cart's run to the right place (t5353 to 5368) as in recording 1768. Where it
 * sinks at 2789,4527 as in recording 1846 (t5037 to 5046); the other four places, and the way back, are Lost City's alone, whose recorded
 * cameras are the recordings' to the tile.
 */
type Lever = { [K in keyof MineState]: K extends `lever${string}` ? K : never }[keyof MineState];

const LEVERS: Record<number, Lever> = {
    4950: 'leverB',
    4951: 'leverA',
    4952: 'leverC',
    4953: 'leverD',
    4954: 'leverE',
    4955: 'leverI',
    4956: 'leverJ',
    4957: 'leverK',
};
export const LEVER_IDS = Object.keys(LEVERS).map(Number);
/** What a lever is for the one tick after it is pulled. */
const LEVER_PULLED = 4958;
const POINTS_SOUND = 'rs:sound/points_change';

/** Nobody finds the points as somebody else did: they lie at random until the player first has to do with them. */
const throwPoints = (player: Player): void => {
    if (!stateOf(player).pointsThrown) {
        update(player, {
            pointsThrown: true,
            ...Object.fromEntries(Object.values(LEVERS).map(lever => [lever, randomBetween(0, 1) === 1])),
        });
    }
};

export const pullLever: objectInteractionActionHandler = ({ player, object }) => {
    throwPoints(player);
    const lever = LEVERS[object.objectId];
    update(player, { [lever]: !stateOf(player)[lever] });
    player.sendMessage('You pull the lever. The old points creak into place.');
    void player.instance.replaceGameObject(LEVER_PULLED, object, 1);
    player.playSound(POINTS_SOUND);
};

/** The board. It shows each point, and the cart on its road, by the bits of varp 383 itself; the roads are layers of it to be shown. */
export const BOARD = { widgetId: 144, start: 221 };
const VARP = 383;
const CART_SETS_OFF = 13;

interface Road {
    /** Its bit of the varp, and its layer of the board. */
    bit: number;
    layer: number;
    ends: 'there' | 'back' | Position;
}

const at = (x: number, y: number): Position => new Position(x, y, 0);

// UNVERIFIED (CQ-104): every road but the one to the far side and the middle one, with their cameras, ticks and lines: Lost City's alone
const Roads = {
    toTheFarSide: { bit: 14, layer: 259, ends: 'there' },
    straightOn: { bit: 15, layer: 245, ends: at(2790, 4522) },
    secondLeft: { bit: 16, layer: 278, ends: at(2790, 4524) },
    middle: { bit: 17, layer: 298, ends: at(2789, 4527) },
    longWay: { bit: 18, layer: 309, ends: at(2791, 4530) },
    lastTurn: { bit: 19, layer: 321, ends: at(2787, 4539) },
    earlyTurn: { bit: 19, layer: 341, ends: at(2787, 4539) },
    roundAbout: { bit: 20, layer: 355, ends: 'back' },
} as const satisfies Record<string, Road>;
const ROADS: Road[] = Object.values(Roads);

/** Where the points send the cart. G and H have no lever, and lie as they lie; K leads nowhere it can come to. */
export const roadOf = ({ leverA, leverB, leverC, leverD, leverE, leverI, leverJ }: MineState): Road => {
    if (!leverB) {
        return leverE ? Roads.straightOn : leverI ? Roads.middle : Roads.longWay;
    }
    if (leverD) {
        return Roads.earlyTurn;
    }
    if (!leverA) {
        return Roads.roundAbout;
    }
    return leverC ? Roads.secondLeft : leverJ ? Roads.lastTurn : Roads.toTheFarSide;
};

const showBoard = (player: Player, road?: Road): void => {
    for (const { layer } of ROADS) {
        player.outgoingPackets.toggleWidgetVisibility(BOARD.widgetId, layer, true);
    }
    player.interfaceState.openWidget(BOARD.widgetId, { slot: 'screen', multi: false });
    if (road) {
        player.outgoingPackets.toggleWidgetVisibility(BOARD.widgetId, road.layer, false);
    }
};

// UNVERIFIED (CQ-104): that a look at the board throws the points too, as Lost City supposes. The recording's player pulled a lever first
export const checkBoard: objectInteractionActionHandler = ({ player }) => {
    throwPoints(player);
    showBoard(player);
};

/** A bit of the varp that no varbit of the cache has, and that nothing keeps. */
const light = (player: Player, bit: number, on: boolean): void => {
    const now = player.metadata.configs?.[VARP] ?? 0;
    player.outgoingPackets.updateClientConfig(VARP, on ? now | (1 << bit) : now & ~(1 << bit));
};

interface View {
    from: Position;
    towards: Position;
}
const EYE = 400;
const LOOKS_AT = 100;
const cutTo = (player: Player, { from, towards }: View): void => {
    player.outgoingPackets.snapCameraTo(from, EYE, 0, 100);
    player.outgoingPackets.turnCameraTowards(towards, LOOKS_AT, 0, 100);
};
const glideTo = (player: Player, { from, towards }: Partial<View>): void => {
    if (from) {
        player.outgoingPackets.snapCameraTo(from, EYE, 1, 10);
    }
    if (towards) {
        player.outgoingPackets.turnCameraTowards(towards, LOOKS_AT, 1, 10);
    }
};

const CART = 'rs:mine_cart';
const CART_SOUND = 'rs:sound/cart_away';
const SINKS_SOUND = 'rs:sound/pool_plop';
const FLOODED_CART = 4945;

const NEAR = { stands: at(2778, 4507), rollsTo: at(2778, 4510) };
const FAR = { stands: at(2779, 4535), rollsTo: at(2776, 4535) };
const NEAR_CART = { from: at(2777, 4511), towards: at(2778, 4506) };
const DOWN_THE_TRACK = { from: at(2777, 4514), towards: at(2778, 4509) };
const FAR_SIDE = { from: at(2776, 4539), towards: at(2779, 4535) };

const off = ({ x, y }: Position, dx: number, dy: number): Position => at(x + dx, y + dy);

/** One player's cart: nobody else sees it, nor stands in its way. */
class RollingCart {
    private npc: Npc | null = null;

    public constructor(private readonly player: Player) {}

    public async stand(where: Position, face: Direction): Promise<void> {
        this.npc = await activeWorld.spawnNpc(CART, where.copy(), face, 0, this.player.personalInstance, { respawn: false });
    }

    public roll(to: Position): void {
        if (!this.npc) {
            return;
        }
        const { walkingQueue, position } = this.npc;
        walkingQueue.clear();
        walkingQueue.valid = true;
        walkingQueue.forced = true;
        const [dx, dy] = [Math.sign(to.x - position.x), Math.sign(to.y - position.y)];
        for (let { x, y } = position; x !== to.x || y !== to.y; ) {
            x += dx;
            y += dy;
            walkingQueue.add(x, y);
        }
    }

    public leave(): void {
        this.npc?.despawn();
        this.npc = null;
    }
}

const floodedCart = ({ x, y }: Position): LandscapeObject =>
    ({ objectId: FLOODED_CART, x, y, level: 0, type: 10, orientation: 1 }) as LandscapeObject;

/** START. The player looks on until it is over; one who is gone by then finds points and fungus as they were. */
export const startCart: buttonActionHandler = async ({ player }) => {
    const road = roadOf(stateOf(player));
    const hold = player.lock.hold('cutscene');
    const cart = new RollingCart(player);
    const seen = async (ticks: number): Promise<void> => {
        await activeWorld.ticks(ticks);
        if (!hold.held) {
            throw new Error('left');
        }
    };
    const sunken = road.ends instanceof Position ? floodedCart(road.ends) : null;
    let isSunken = false;
    try {
        light(player, CART_SETS_OFF, true);
        await cart.stand(NEAR.stands, 'NORTH');
        cutTo(player, NEAR_CART);

        await seen(1);
        player.interfaceState.closeAllSlots();
        light(player, CART_SETS_OFF, false);
        player.playSound(CART_SOUND);
        glideTo(player, DOWN_THE_TRACK);
        cart.roll(NEAR.rollsTo);

        await seen(3);
        light(player, road.bit, true);
        showBoard(player, road);
        if (road.ends === 'there') {
            cart.leave();
            cutTo(player, FAR_SIDE);
            await seen(1);
            await cart.stand(FAR.stands, 'WEST');
            await seen(1);
        } else if (road.ends === 'back') {
            cutTo(player, DOWN_THE_TRACK);
            await seen(2);
        } else {
            cart.leave();
            cutTo(player, { from: off(road.ends, 0, 4), towards: off(road.ends, -1, 0) });
            await seen(2);
        }

        player.interfaceState.closeAllSlots();
        light(player, road.bit, false);
        if (road.ends === 'there') {
            player.playSound(CART_SOUND);
            glideTo(player, { towards: FAR.rollsTo });
            cart.roll(FAR.rollsTo);
            await seen(5);
        } else if (road.ends === 'back') {
            player.playSound(CART_SOUND);
            glideTo(player, NEAR_CART);
            cart.roll(NEAR.stands);
            await seen(5);
        } else {
            player.playSound(SINKS_SOUND);
            glideTo(player, { from: off(road.ends, 1, 4), towards: road.ends });
            player.personalInstance.spawnGameObject(sunken!);
            isSunken = true;
            await seen(3);
        }
    } catch {
        return;
    } finally {
        cart.leave();
        if (isSunken) {
            player.personalInstance.despawnGameObject(sunken!);
        }
        if (hold.held) {
            player.outgoingPackets.resetCamera();
        }
        hold.release();
    }
    await cartHasRun(player, road);
};

const cartHasRun = async (player: Player, road: Road): Promise<void> => {
    if (road.ends === 'back') {
        player.sendMessage("How useful, it's come right back to where it started.");
    } else if (road.ends !== 'there') {
        update(player, { fungusInNearCart: false });
        player.sendMessage('Oh dear, the mine cart seems to have sunk.');
    } else if (stateOf(player).fungusInNearCart) {
        update(player, { fungusInNearCart: false, fungusInFarCart: true });
        if (!(await dialogue([player], [player => [Mood.quiz, `I wonder if that cart is anywhere useful now?`]]))) {
            return;
        }
    }
    showBoard(player, road);
};

const FAR_CART_X = 2774;
const isFar = ({ x }: { x: number }): boolean => x === FAR_CART_X;

export const fungusIntoCart: itemOnObjectActionHandler = ({ player, object }) => {
    if (isFar(object)) {
        player.sendMessage("I just went to all the effort of getting this over here. I'm not sending it back.");
        return;
    }
    if (stateOf(player).fungusInNearCart) {
        player.sendMessage("There's already a load of fungus in this cart.");
        return;
    }
    if (player.removeFirstItem(GLOWING_FUNGUS) === -1) {
        return;
    }
    update(player, { fungusInNearCart: true });
    player.sendMessage('You place the glowing fungus in the mine cart.');
};

export const searchCart: objectInteractionActionHandler = async ({ player, object }) => {
    const which = isFar(object) ? 'fungusInFarCart' : 'fungusInNearCart';
    if (!stateOf(player)[which]) {
        player.sendMessage('The cart is empty.');
        return;
    }
    let takes = false;
    await dialogue(
        [player],
        [
            options =>
                titled("There's a glowing fungus I placed in here earlier.", [
                    'Take it.',
                    [execute(() => (takes = true))],
                    'Leave it.',
                    [],
                ]),
        ],
    );
    if (takes && stateOf(player)[which]) {
        update(player, { [which]: false });
        giveOrDrop(player, { itemId: gameId(GLOWING_FUNGUS), amount: 1 });
    }
};
