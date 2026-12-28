import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { inCombat } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { type Gate, swing } from '@plugins/objects/doors/swinging-gates';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { endsAt } from '@plugins/skills/agility/held';
import { hurt, keepsFooting, pDelay } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { MINIONS_STAY, isInTomb, queenComes } from './queen';
import { Item, Stage, carries, comesTo, goesFrom, isDone, notes, says, stageOf, wearsBeads } from './stages';
import { UNDEAD, undeadCome } from './undead';

/** The door in the hill behind the palms, and the way down to Rashiliyia's tomb: quest_zombiequeen.rs2. */

// The palms, and the doors behind them

const LEFT = { x: 2917, y: 3090, palm: 2244, carved: 2240, open: 2238 };
const RIGHT = { x: 2916, y: 3090, palm: 2245, carved: 2241, open: 2239 };
export const CARVED_DOORS = [LEFT.carved, RIGHT.carved];
export const OPEN_DOORS = [LEFT.open, RIGHT.open];
const STAY_APART = 50;
const NEAR = 2;

type Form = 'palm' | 'carved' | 'open';
interface Doors {
    form: Form;
    /** Counts the changes: palms that were parted again meanwhile do not spring back for the time before. */
    change: number;
}
const doorsOf = new WeakMap<WorldInstance, Doors>();
const shows = (instance: WorldInstance, form: Form): void => {
    const { change } = doorsOf.get(instance) ?? { change: 0 };
    doorsOf.set(instance, { form, change: change + 1 });
    for (const leaf of [LEFT, RIGHT]) {
        const original = { objectId: leaf.palm, x: leaf.x, y: leaf.y, level: 0, type: 10, orientation: 3 } as LandscapeObject;
        // A little longer than they stay apart: what hides them is the palms springing back, below
        void showStage(instance, original, leaf[form], STAY_APART + 5);
    }
};
/** Whether whoever parted them is still there or not; they are told if they stand by. */
const springBack = (instance: WorldInstance, player: Player): void => {
    shows(instance, 'palm');
    const { x, y } = player.position;
    if (player.inWorld && [LEFT, RIGHT].some(leaf => Math.max(Math.abs(leaf.x - x), Math.abs(leaf.y - y)) <= NEAR)) {
        player.sendMessage('The trees spring back into place and hide the doors again.');
    }
};
const springBackLater = async (player: Player): Promise<void> => {
    const { instance } = player;
    const before = doorsOf.get(instance)?.change;
    await schedule(STAY_APART);
    if (doorsOf.get(instance)?.change === before) {
        springBack(instance, player);
    }
};
const partsPalms = (player: Player, form: Form): void => {
    shows(player.instance, form);
    void springBackLater(player);
};

export const searchesPalms: objectInteractionActionHandler = ({ player }) => {
    if (doorsOf.get(player.instance)?.form === 'carved') {
        player.sendMessage('The trees are already pulled apart revealing some doors.');
        return;
    }
    player.sendMessage('You search the palm trees...');
    player.sendMessage('...and reveal an ancient doorway set into the side of the hill!');
    partsPalms(player, 'carved');
};

const QUEEN_AFTER = 6;
const queenWaits = async (player: Player): Promise<void> => {
    await schedule(QUEEN_AFTER);
    if (player.inWorld) {
        await queenComes(player);
    }
};
const creakOpen = (player: Player): void => {
    partsPalms(player, 'open');
    player.sendMessage('A shimmering light dances over the doors, before you can blink, the doors');
    player.sendMessage('creak open.');
    void queenWaits(player);
};
const hasOpenedThem = (player: Player): boolean => stageOf(player) >= Stage.unlockedHill;

export const opensCarvedDoors: objectInteractionActionHandler = async ({ player }) => {
    if (hasOpenedThem(player)) {
        creakOpen(player);
        return;
    }
    await says(player, `There seems to be some sort of recepticle on the door.\nPerhaps it needs a key?`);
};
export const searchesCarvedDoors: objectInteractionActionHandler = async ({ player }) => {
    if (hasOpenedThem(player)) {
        creakOpen(player);
        return;
    }
    if (stageOf(player) === Stage.inSonsTomb) {
        notes(player, { foundLock: true });
    }
    await says(
        player,
        `Examining the door, you see that it has a very\nstrange lock. You're shocked to find that it seems to\nbe made out of bone!`,
    );
};
export const triesShard = ({ player }: ItemOnObjectAction): Promise<unknown> =>
    says(
        player,
        `You try to use the bone shard on the lock. Although it is about the right size, you find that it just doesn't fit the delicate lock mechanism.`,
    );
export const unlocksHill = async ({ player }: ItemOnObjectAction): Promise<void> => {
    player.sendMessage('You try the bone key with the lock.');
    if (await waitsThere(player, 0)) {
        goesFrom(player, Stage.inSonsTomb, Stage.unlockedHill);
        creakOpen(player);
    }
};

const INSIDE = new Position(2929, 9525, 0);
export const OUTSIDE = new Position(2916, 3093, 0);
export const entersHill = async ({ player }: { player: Player }): Promise<void> => {
    if (!hasOpenedThem(player)) {
        springBack(player.instance, player);
        return;
    }
    player.sendMessage('You walk into the darkness of the cavern.');
    player.playSound('rs:sound/grate_close');
    player.teleport(INSIDE.copy());
    await says(
        player,
        `The doors close behind you with the sound of crunching bone.\nBefore you stretches a winding tunnel blocked by an ancient gate.`,
    );
};

// Out again

/** The door lets nobody out who has its key and does not use it, and everybody who has none. */
export const opensExit: objectInteractionActionHandler = async ({ player }) => {
    void queenComes(player);
    if (!(await waitsThere(player, 3))) {
        return;
    }
    if (!carries(player, Item.key)) {
        player.teleport(OUTSIDE.copy());
        await says(player, `The doors creak open revealing the bright daylight.\nYou walk outside into the warmth of the jungle heat.`);
        return;
    }
    player.sendMessage('The door seems to be locked!');
    for (const cry of [`Oh no, I'm going to be stuck in here forever!`, 'How will I ever get out!', `I'm too young to die!`]) {
        if (!(await waitsThere(player, 1))) {
            return;
        }
        player.forceChat(cry);
    }
};
export const searchesExit: objectInteractionActionHandler = async ({ player }) => {
    void queenComes(player);
    await says(player, `You can see a small recepticle, not unlike the one on the opposite side of the door!`);
};
const UNLOCKS = 'You unlock the door with the key.';
/** UNVERIFIED (CB-128): a note of Lost City's that it does not play, as the sound with which Rashiliyia comes. A film with its sound would settle both. */
const UNLOCK_SOUND = 'rs:sound/scrape';
export const unlocksExit = async ({ player }: ItemOnObjectAction): Promise<void> => {
    void queenComes(player);
    for (const line of [
        UNLOCKS,
        'The doors creak open revealing bright daylight.',
        'You walk outside into the warmth of the jungle heat.',
    ]) {
        player.sendMessage(line);
        if (line === UNLOCKS) {
            player.playSound(UNLOCK_SOUND);
        }
        if (!(await waitsThere(player, 1))) {
            return;
        }
    }
    if (!isDone(player) && !carries(player, Item.remains)) {
        player.sendMessage('You get a sense that something seems incomplete.');
    }
    player.teleport(OUTSIDE.copy());
};

// The gate, and the rocks below it

const GATE: Gate = {
    shut: [
        { objectId: 2255, x: 2928, y: 9516, orientation: 1 },
        { objectId: 2256, x: 2929, y: 9516, orientation: 1 },
    ],
    open: [
        { objectId: 1562, x: 2928, y: 9517, orientation: 0 },
        { objectId: 1563, x: 2929, y: 9517, orientation: 2 },
    ],
};
/**
 * UNVERIFIED (CB-133): recorded at the village's metal gate, which is this one's twin by model and by open leaves (OSRS 355 t6117); nobody has recorded
 * the tomb's. Lost City has grate_open at both. A film of the tomb with its sound would settle it.
 */
const GATE_SOUND = 'rs:sound/iron_door_open';
const GATE_Y = 9516;
const SOUTH_OF_GATE = new Position(2929, 9515, 0);
const NORTH_OF_GATE = new Position(2929, 9518, 0);
export const searchesGate: objectInteractionActionHandler = ({ player }) =>
    void says(
        player,
        `There is an ancient symbol on the gate. It looks like a human figure with something around its neck. It looks pretty scary.`,
    );
export const opensGate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const isGoingIn = player.position.y > GATE_Y;
    if (isGoingIn && !wearsBeads(player)) {
        void queenComes(player);
        return;
    }
    void swing(player.instance, GATE);
    player.playSound(GATE_SOUND);
    if (isGoingIn) {
        player.teleport(SOUTH_OF_GATE.copy());
    } else {
        player.teleport(NORTH_OF_GATE.copy());
        void queenComes(player);
    }
    if (wearsBeads(player)) {
        comesTo(player, Stage.enteredWithBeads);
        player.sendMessage('The Beads of the Dead start to glow...');
    }
};

const ROCKS_HOLD = [150, 252] as const;
const AMONG_THE_ROCKS = new Position(2928, 9513, 0);
const BELOW_THE_ROCKS = new Position(2928, 9511, 0);
export const climbsRocks: objectInteractionActionHandler = async ({ player }) => {
    void queenComes(player);
    const isGoingDown = player.position.y > 9512;
    if (isGoingDown && !isDone(player) && !wearsBeads(player)) {
        player.sendMessage('You simply cannot concentrate enough to climb down the rocks.');
        return;
    }
    const isSteady = keepsFooting(player, ...ROCKS_HOLD);
    const to = isGoingDown || !isSteady ? BELOW_THE_ROCKS : SOUTH_OF_GATE;
    await endsAt(
        player,
        to,
        async () => {
            player.sendMessage(`You carefully try to pick your way ${isGoingDown ? 'down' : 'through'} the rocks.`);
            if (!isSteady) {
                player.sendMessage('You fall!');
            }
            player.teleport(AMONG_THE_ROCKS.copy());
            await pDelay(2);
            player.teleport(to.copy());
            await pDelay(2);
        },
        () => {
            if (isSteady) {
                player.sendMessage(`You manage to carefully clamber ${isGoingDown ? 'down' : 'up'}.`);
                player.skills.addExp('agility', 1);
                return;
            }
            player.sendMessage('You take damage!');
            player.forceChat('Ooooff!');
            hurt(player, 1);
        },
    );
};

// The coins that are none

/** The side of the square in which they hear it: five tiles every way. */
const HEAR_IT_WITHIN = 11;
export const touchesCoins = (player: Player): string[] => {
    const { position, instance } = player;
    const isFighting = inCombat(player);
    for (const npc of activeWorld.findNearbyNpcs(position, HEAR_IT_WITHIN, instance.instanceId)) {
        if (UNDEAD.includes(npc.key)) {
            turnOn(npc, player);
        }
    }
    if (isInTomb(player) && !isFighting) {
        void undeadCome(player, MINIONS_STAY, true);
    }
    return [
        'As soon as you touch the coins',
        'you hear the grinding sound of bones',
        'against stone as you see skeletons and',
        'zombies rising up out of the ground.',
        'The coins turn to dust in your hands.',
    ];
};
