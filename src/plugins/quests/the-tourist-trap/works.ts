import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { fadeIn, fadeOut } from '@engine/interface/fade';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Direction } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { dealDamage } from '@plugins/combat/core/hits';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import { waitsThere } from '@plugins/quests/waits-there';
import { keepsFooting, onObstacle } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { takeExactly } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { DRIVER } from './driver';
import { isHere, nearest } from './guards';
import { ANA_IN_BARREL, type AnasPlace, BARREL, Stage, carries, holdsAna, isUnderWay, reaches, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * What the camp's rock goes out by, and Ana with it: barrels, the cart on its rails, the winch over the lift, and the wagon. quest_desertrescue.rs2, with
 * the remake's own movements and its two minecarts, which are NPCs.
 *
 * UNVERIFIED (MF-201 p): how far and how fast the cart rolls, that it is seen by who has sent it alone, the order of the barrel's three movements, and the
 * fade as the wagon leaves. The rails lie on the map, and the lengths are the movements' own; a film of the ride would settle the rest.
 */
const ANA = { npc: 'rs:ana:4982', key: 'ana', name: 'Ana (in a Barrel)' };
const TOO_MUCH = `You're carrying so many items that you cannot manage Ana as well.`;
const Movement = { lifts: 5050, holds: 5051, setsDown: 5052, jumpsIn: 5049, winches: 5054, winchTurns: 5053, climbsOn: 828 };
const pause = (ticks: number): Promise<void> => activeWorld.ticks(ticks);
const CYCLES = 30;
const lasts = (cycles: number): number => Math.ceil(cycles / CYCLES);
/** Begun so late that it ends with its last tick: none of these holds its last picture, and one would be seen standing there between it and what follows. */
const endsWithTick = (id: number, cycles: number) => ({ id, delay: lasts(cycles) * CYCLES - cycles });
const box = (player: Player, ...lines: string[]): Promise<boolean> =>
    dialogue(
        [player],
        lines.map(line => (text: unknown) => line),
    );
const boxed = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player, ANA], tree);

/** The barrel lifted, held and set down on something: each movement begins where the one before it ends. The third has it out of the hands: `isSet` shows it there. */
const setsBarrelOn = async (player: Player, isSet: () => unknown): Promise<void> => {
    player.playAnimation(endsWithTick(Movement.lifts, 47));
    await pause(lasts(47));
    player.playAnimation(Movement.holds);
    await pause(1);
    player.playAnimation(Movement.setsDown);
    await isSet();
    await pause(lasts(34));
};
/** Whether Ana, if she is there, came with them. */
const picksUpAna = async (player: Player, from: AnasPlace, words: DialogueTree, stage: number): Promise<void> => {
    if (!(await boxed(player, words)) || stateOf(player).ana !== from) {
        return;
    }
    if (player.inventory.getFirstOpenSlot() === -1) {
        await box(player, TOO_MUCH);
        return;
    }
    player.giveItem(gameId(ANA_IN_BARREL));
    update(player, { ana: undefined });
    reaches(player, stage);
    player.sendMessage('You pick up Ana in a Barrel.');
};

// --- The cart ---

export const CART = 2684;
interface CartEnd {
    at: Position;
    /** As far as it is seen to roll along its rails. */
    rollsTo: Position;
    faces: Direction;
    /** The tile behind it on the rails, from which one looks the way it rolls. */
    boardsFrom: Position;
    /** Where one gets out who has ridden to this end. */
    getsOutAt: Position;
    says: string;
}
const BY_LIFT: CartEnd = {
    at: new Position(3303, 9417, 0),
    rollsTo: new Position(3312, 9417, 0),
    faces: 'EAST',
    boardsFrom: new Position(3302, 9417, 0),
    getsOutAt: new Position(3302, 9417, 0),
    says: `You appear back in the barrel loading room. A nearby slave looks surprised to see you popping out of the cart.`,
};
const BY_ANA: CartEnd = {
    at: new Position(3318, 9430, 0),
    rollsTo: new Position(3318, 9421, 0),
    faces: 'SOUTH',
    boardsFrom: new Position(3318, 9431, 0),
    getsOutAt: new Position(3319, 9431, 0),
    says: `You appear in a large open room with what looks like lots of miners working away. This is a very rough looking area, the miners look like they're on their last legs.`,
};
const isEnd = ({ x, y }: LandscapeObject, { at }: CartEnd): boolean => x === at.x && y === at.y;

export const looksAtCart = ({ player, object }: ObjectInteractionAction): Promise<boolean> =>
    box(
        player,
        isEnd(object, BY_LIFT)
            ? `This cart is being unloaded into this section of the mine. Before being sent back to another section for another load.`
            : `This mine cart is being loaded up with new rocks and stone. It gets sent to a different section of the mine for unloading.`,
    );

const FULL_CART = 'rs:minecart';
const EMPTY_CART = 'rs:minecart:4981';
/** Nine tiles, two of them a tick, and one more in which it is seen to arrive. */
const ROLLS_FOR = 6;
/** Of 0.87 seconds each: as long as it rolls. */
const ROLLS_HEARD = 4;
/** For who has sent it alone. It stands there for a tick before it rolls: sent off in the tick it comes, it would first be drawn two tiles on. */
const cartStands = (player: Player, form: string, at: Position, faces: Direction): Promise<Npc> =>
    activeWorld.spawnNpc(form, at.copy(), faces, 0, player.personalInstance, { respawn: false });
const rolls = async (player: Player, cart: Npc, to: Position): Promise<void> => {
    cart.walkingQueue.speed = 'run';
    cart.pathfinding.walkTo(to.copy(), { pathingSearchRadius: 16 });
    player.playSound('rs:sound/tt_cart_loop', ROLLS_HEARD);
    await pause(ROLLS_FOR);
    if (cart.exists) {
        cart.despawn();
    }
};
/** The map's cart is out of sight for as long as another stands or rolls in its place, and back in the tick that one goes. */
const inItsPlace = async (player: Player, object: LandscapeObject, goes: () => Promise<void>): Promise<void> => {
    showLocAs(player, object, null);
    try {
        await goes();
    } finally {
        showLocAs(player, object, object.objectId);
    }
};

const RIDES = { low: 100, high: 250, tries: 3 };
const FALL_HURTS = [1, 4] as const;
const MISSES = `You fail to fit yourself into the cart in time before it starts its journey.`;
interface Failure {
    movement: number;
    cycles: number;
    /** In which tick they are down, and told so. */
    down: number;
    says?: string;
    /** So that its thud, eleven cycles in, is heard as they come down: on the feet at cycle 48, on the back at 149 (rune-js-music, out of the two movements). */
    heard?: number;
}
/** UNVERIFIED (MF-201 w): that the first is heard by the sound of the second, whose name says that one falls back. */
const FAILS: Failure[] = [
    { movement: 5046, cycles: 209, down: 2, says: 'You bang your head on the cart as you try to jump in.', heard: 37 },
    { movement: 5047, cycles: 201, down: 5, says: 'You jump onto the edge of the cart, but fall off.', heard: 138 },
    { movement: 5048, cycles: 344, down: 2 },
];
const ridesCart = async (player: Player, object: LandscapeObject): Promise<void> => {
    const [from, to] = isEnd(object, BY_LIFT) ? [BY_LIFT, BY_ANA] : [BY_ANA, BY_LIFT];
    if (!(await walkUpTo(player, from.boardsFrom))) {
        return;
    }
    const { rides } = stateOf(player);
    if (rides < RIDES.tries && !keepsFooting(player, RIDES.low, RIDES.high)) {
        update(player, { rides: rides + 1 });
        const { movement, cycles, down, says, heard } = FAILS[randomBetween(0, FAILS.length - 1)];
        await onObstacle(player, async () => {
            player.face(from.at.copy());
            player.playAnimation(movement);
            if (heard !== undefined) {
                player.playSound('rs:sound/tt_fall_back', 1, heard);
            }
            await pause(down);
            player.sendMessage(MISSES);
            if (says) {
                player.sendMessage(says);
                dealDamage(player, { damage: randomBetween(...FALL_HURTS), atOnce: true });
            }
            await pause(lasts(cycles) - down);
        });
        return;
    }
    update(player, { rides: 0 });
    await onObstacle(player, async () => {
        player.face(from.at.copy());
        player.playAnimation(endsWithTick(Movement.jumpsIn, 50));
        await pause(lasts(50));
        try {
            player.setUnseen(true);
            await inItsPlace(player, object, async () => {
                const cart = await cartStands(player, EMPTY_CART, from.at, from.faces);
                await pause(1);
                await rolls(player, cart, from.rollsTo);
            });
        } finally {
            player.setUnseen(false);
        }
        if (isHere(player)) {
            player.playAnimation(null);
            player.teleport(to.getsOutAt.copy());
        }
    });
    reaches(player, Stage.rodeCart);
    await box(player, to.says);
};
export const searchesCart = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    await talks(
        [player, ANA],
        [
            text => `You search the mine cart...`,
            text => `There may be just enough space to squeeze yourself into the cart. Would you like to try?`,
            options => [
                `Yes, of course.`,
                holdsAna(player)
                    ? [ana => [Mood.idle, `There isn't enough space for both you and this barrel in the cart.`]]
                    : [comesTo(player, () => ridesCart(player, object))],
                `No thanks, it looks pretty dangerous.`,
                [execute(() => player.sendMessage('You decide not to get into the dangerous looking mine cart.'))],
            ],
        ],
    );
};
export const putsAnaInCart = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    if (isEnd(object, BY_LIFT)) {
        await box(player, `You dare not put the barrel back in the mine cart. The guards might see you.`);
        return;
    }
    if (!holdsAna(player)) {
        return;
    }
    takeExactly(player, [ANA_IN_BARREL, 1]);
    update(player, { ana: 'mineCart' });
    reaches(player, Stage.anaInCart);
    await onObstacle(player, async () => {
        let loaded: Promise<void> | undefined;
        await setsBarrelOn(player, () => {
            loaded = inItsPlace(player, object, async () => {
                const full = await cartStands(player, FULL_CART, BY_ANA.at, BY_ANA.faces);
                await pause(lasts(34));
                await rolls(player, full, BY_ANA.rollsTo);
                const empty = await cartStands(player, EMPTY_CART, BY_ANA.rollsTo, 'NORTH');
                await pause(1);
                await rolls(player, empty, BY_ANA.at);
            });
        });
        await loaded;
    });
    await box(player, `You carefully place Ana in the barrel into the mine cart. Soon the cart moves out of sight and then it returns.`);
};

// --- Barrels ---

export const FULL_BARREL = 2680;
export const EMPTY_BARREL = 2681;
const FILLED_WITH = ['rocks rich in tin ore', 'rocks with copper ore', 'sand', 'rocks with iron ore', 'coal', 'debris'];
const SLAVES_USE = `Slaves use this to load up the rocks and stones that they're mining.`;
const isByCart = ({ x, y }: LandscapeObject): boolean => Math.max(Math.abs(x - BY_LIFT.at.x), Math.abs(y - BY_LIFT.at.y)) <= 3;

export const looksInFull = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    box(player, `You search the full barrel... It's full of rocks.`);
export const looksInEmpty = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    box(player, `This looks like an empty mining barrel. ${SLAVES_USE}`);

/** Whether the search is for Ana, who is sent ahead: among the barrels by the cart she is found, wherever else she is not. */
const looksForAna = async (player: Player, object: LandscapeObject): Promise<boolean> => {
    const { ana } = stateOf(player);
    if (ana === 'lift') {
        player.sendMessage(`Ana is in a barrel on the lift underground, she's not here!`);
        return true;
    }
    if (ana !== 'mineCart') {
        return false;
    }
    if (!isByCart(object)) {
        player.sendMessage('You can see plenty of barrels, but not the one with Ana in it.');
        return true;
    }
    await picksUpAna(
        player,
        'mineCart',
        [text => `You search the barrels and find Ana.`, ana => [Mood.angry, `Let me out!`]],
        Stage.anaAcross,
    );
    return true;
};
export const searchesFull = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!(await looksForAna(player, object))) {
        const what = FILLED_WITH[randomBetween(0, FILLED_WITH.length - 1)];
        await box(player, `This looks like a full mining barrel. ${SLAVES_USE} This barrel is full of ${what}.`);
    }
};

const GONE_FOR = 100;
export const searchesEmpty = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (holdsAna(player)) {
        player.sendMessage(`You cannot carry another barrel while you're carrying Ana.`);
        return;
    }
    if (await looksForAna(player, object)) {
        return;
    }
    if (carries(player, BARREL)) {
        player.sendMessage('You can only manage one of these at a time.');
        return;
    }
    await dialogue(
        [player],
        [
            item => [BARREL, `This barrel is quite big, but you may be able to carry one. Would you like to take one?`],
            options => [
                `Yeah, cool!`,
                [
                    execute(() => {
                        if (!player.giveItem(gameId(BARREL))) {
                            player.instance.spawnWorldItem({ itemId: gameId(BARREL), amount: 1 }, player.position.copy(), {
                                owner: player,
                                expires: 200,
                            });
                        }
                        void isTaken(player, object);
                    }),
                    item => [BARREL, `You take the barrel, it's not that heavy, just awkward.`],
                ],
                `No thanks.`,
                [],
            ],
        ],
    );
};
const isTaken = async ({ instance }: Player, object: LandscapeObject): Promise<void> => {
    instance.hideGameObject(object);
    await schedule(GONE_FOR);
    instance.showGameObject(object);
};

// --- Up the shaft ---

export const WINCH = 18888;
export const looksAtWinch = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    box(player, `This looks like a winch, it probably brings rocks up from underground.`);
/** Only from here, looking west, does the hand stay at the crank all the way round (rune-js-cutscenes, out of the two movements). */
const AT_CRANK = new Position(3280, 3018, 0);
/** Of 1.15 seconds each: as long as the crank turns. */
const TURNS_HEARD = 6;
export const operatesWinch = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!(await walkUpTo(player, AT_CRANK))) {
        return;
    }
    player.sendMessage('You try to operate the winch.');
    await onObstacle(player, async () => {
        player.face(new Position(AT_CRANK.x - 1, AT_CRANK.y, 0));
        player.instance.animateGameObject(object, Movement.winchTurns);
        player.playAnimation(Movement.winches);
        player.playSound('rs:sound/tt_winching_loop', TURNS_HEARD);
        await pause(lasts(329));
    });
    if (stateOf(player).ana !== 'lift') {
        await box(player, `You operate the winch but nothing significant seems to happen. You're not really sure what it should do.`);
        return;
    }
    update(player, { ana: 'winch' });
    reaches(player, Stage.anaUp);
    // UNVERIFIED (MF-201 w): that its three knocks are the "muffled sound" of this box: by the sound's name and shape alone
    player.playSound('rs:sound/tt_knocking');
    await dialogue(
        [player, { ...ANA, name: 'Ana (in-a-barrel),' }],
        [
            text =>
                `You see a barrel coming to the surface. Before too long you haul it onto the side. The barrel seems quite heavy and you hear a muffled sound coming from inside.`,
            ana => [Mood.angry, `Get me OUT OF HERE!`],
        ],
    );
};
/** Beside the winch, and only as long as she is in it (varbit 2808). */
export const HAULED_BARREL = 18963;
export const looksInHauled = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    box(player, `This looks like an interesting mining barrel.`);
export const searchesHauled = ({ player }: ObjectInteractionAction): Promise<void> =>
    picksUpAna(
        player,
        'winch',
        [text => `You search the barrel and find Ana.`, ana => [Mood.angry, `Let me out of here, I feel sick!`]],
        Stage.anaFromWinch,
    );

// --- The wagon ---

export const WAGON = 2682;
const IN_DESERT = new Position(3258, 3029, 0);
export const looksAtWagon = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    box(
        player,
        `A sturdy looking cart for carrying barrels of rocks out of the mining camp.`,
        `The cart driver seems to be busy inspecting the cart for defects.`,
    );
const ridesOut = async (player: Player): Promise<void> => {
    if (player.inventory.getFirstOpenSlot() === -1) {
        await box(player, TOO_MUCH);
        return;
    }
    await onObstacle(player, async () => {
        player.playAnimation(Movement.climbsOn);
        await fadeOut(player);
        if (!isHere(player) || stateOf(player).ana !== 'wagon') {
            return;
        }
        player.giveItem(gameId(ANA_IN_BARREL));
        update(player, { ana: undefined, driverWaits: false, isOut: true });
        reaches(player, Stage.escaped);
        player.teleport(IN_DESERT.copy());
        await pause(1);
    });
    void fadeIn(player);
    if (holdsAna(player)) {
        await box(
            player,
            `As soon as you get on the cart, it starts to move. Before too long you are past the gates. You jump off the cart taking Ana with you.`,
        );
    }
};
export const searchesWagon = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const { ana, driverWaits } = stateOf(player);
    if (ana !== 'wagon') {
        if (holdsAna(player)) {
            await box(player, `There should be enough space for Ana (in the barrel) to go on here.`);
        } else {
            player.sendMessage('You search the mine cart.');
            player.sendMessage('This looks like a mine cart which takes barrels out of the encampment to Al Kharid.');
        }
        return;
    }
    if (!driverWaits) {
        await box(player, `You can see the barrel with Ana in it on the cart already.`);
        return;
    }
    await talks(
        [player, { npc: nearest(player, [DRIVER], 10) ?? DRIVER, key: 'driver' }],
        [
            text => `There is space on the cart for you get on, would you like to try?`,
            options => [
                `Yes, I'll get on.`,
                [text => `You decide to climb onto the cart.`, comesTo(player, () => ridesOut(player))],
                `No, I've got other plans.`,
                [execute(() => player.sendMessage('You decide not to get onto the cart.'))],
                `Attract mine cart drivers attention.`,
                [driver => [Mood.neutral, `Hurry up, get in the cart or I'll go without you!`]],
            ],
        ],
    );
};
export const putsAnaOnWagon = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (!holdsAna(player) || !isUnderWay(player)) {
        return;
    }
    takeExactly(player, [ANA_IN_BARREL, 1]);
    // Seen on the wagon as she is set down, and there whatever comes between
    const isOnWagon = evenIfTheyLeave(player, () => {
        update(player, { ana: 'wagon', driverWaits: false });
        reaches(player, Stage.anaOnWagon);
    });
    if (await waitsThere(player, 0)) {
        await onObstacle(player, () => setsBarrelOn(player, isOnWagon));
    }
    isOnWagon();
    await box(
        player,
        `You place Ana (In the barrel) carefully on the cart. This was the last barrel to go on the cart, but the cart driver doesn't seem to be in any rush to get going. And the desert heat will soon get to Ana.`,
    );
};
