import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dropFor, ownsAny } from '@plugins/combat/core/drop-for';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, swingDoor, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { type Tile, walksBy } from '@plugins/quests/shadow-of-the-storm/steps';
import { waitsThere } from '@plugins/quests/waits-there';
import { CELL_KEYS, EADGAR, GODRIC, PRISON_KEY, Stage, comesTo, hasMark, marks, stageOf } from './stages';

/** The stronghold's prison: its door, the two who guard it asleep, and the two in its cells. quest_troll.rs2, troll_stronghold_camp_guard.rs2. */

export const GENERALS = ['rs:troll_general', 'rs:troll_general:1116', 'rs:troll_general:1117'];
/** "He will drop a prison key" (tip.it, October 2006): to a killer who has none, until they have been in the prison. */
export const generalLosesKey: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer) && stageOf(killer) < Stage.enteredPrison && !ownsAny(killer, PRISON_KEY)) {
        dropFor(npc, killer, PRISON_KEY);
    }
};

const PRISON_LOCK = 'rs:sound/lockeddoor';
const PRISON_LEAF = 3781;
/** The door, heard with its lock, both in the tick it opens (OSRS 740 t1471). */
export const opensPrison: objectInteractionActionHandler = async ({ player, object }) => {
    if (stageOf(player) < Stage.enteredPrison) {
        if (!takeOne(player, PRISON_KEY)) {
            player.sendMessage('You need a key.');
            return;
        }
        player.sendMessage('You unlock the prison door.');
        comesTo(player, Stage.enteredPrison);
    }
    player.playSound(PRISON_LOCK);
    await walkThroughDoor(player, object, PRISON_LEAF, onDoorAxis(player, object));
};

/** Whom each guards, and what he becomes when he wakes. */
const POCKETS: Record<string, { key: string; awake: string; isEmptyTo: (player: Player) => boolean }> = {
    'rs:twig:1128': { key: CELL_KEYS.godric, awake: 'rs:twig:1126', isEmptyTo: player => stageOf(player) >= Stage.freedGodric },
    'rs:berry:1129': { key: CELL_KEYS.eadgar, awake: 'rs:berry', isEmptyTo: player => hasMark(player, 'freedEadgar') },
};
export const POCKET_GUARDS = Object.keys(POCKETS);
const THIEVING = 30;
/** UNVERIFIED (CB-107): the chances, Lost City's alone. */
const CHANCE = [100, 240] as const;
const REACHES_IN = 881;
const PICK = 'rs:sound/pick';

/** The words and the ticks as recorded of one who had freed the prisoner (OSRS 740 t1738). */
export const picksPocket: npcInteractionActionHandler = async ({ player, npc }) => {
    const pocket = POCKETS[npc.key];
    if (combatStateOf(player).nextAttackTick > player.tickQueue.currentTick) {
        player.sendMessage("You can't pickpocket during combat.");
        return;
    }
    if (player.skills.getLevel('thieving') < THIEVING) {
        player.sendMessage(`You need to be a level ${THIEVING} thief to pick the guard's pocket.`);
        return;
    }
    player.sendMessage("You attempt to pick the guard's pocket.");
    if (!pocket || !(await waitsThere(player, 0))) {
        return;
    }
    if (!npc.exists || isDying(npc)) {
        player.sendMessage("Too late, they're dead.");
        return;
    }
    if (!statRandom(player.skills.getLevel('thieving'), ...CHANCE)) {
        npc.say("What do you think you're doing?");
        player.sendMessage("You fail to pick the guard's pocket.");
        if (npc.key !== pocket.awake) {
            setPhase(npc, pocket.awake);
        }
        turnOn(npc, player);
        return;
    }
    player.playAnimation(REACHES_IN);
    player.playSound(PICK);
    if (player.inventory.has(pocket.key) || pocket.isEmptyTo(player)) {
        player.sendMessage("You pick the guard's pocket but find nothing.");
        return;
    }
    giveOrDrop(player, { itemId: gameId(pocket.key), amount: 1 });
    player.sendMessage("You pick the guard's pocket and find a key.");
};

interface Cell {
    prisoner: string;
    key: string;
    leaf: number;
    /** Where he stands when he is not there, as he is called for. */
    stands: Position;
    /** To his door, and once it is open, away. */
    toDoor: Tile;
    away: Tile[];
    thanks: string;
    isEmptyTo: (player: Player) => boolean;
    frees: (player: Player) => void;
}

const CELLS: Record<number, Cell> = {
    3767: {
        prisoner: GODRIC,
        key: CELL_KEYS.godric,
        leaf: 3768,
        stands: new Position(2827, 10077, 0),
        toDoor: [2831, 10078],
        away: [
            [2835, 10078],
            [2835, 10062],
            [2824, 10050],
        ],
        thanks: 'Thank you, my friend.',
        isEmptyTo: player => stageOf(player) >= Stage.freedGodric,
        frees: player => comesTo(player, Stage.freedGodric),
    },
    3765: {
        prisoner: EADGAR,
        key: CELL_KEYS.eadgar,
        leaf: 3766,
        stands: new Position(2827, 10081, 0),
        toDoor: [2831, 10082],
        away: [
            [2835, 10082],
            [2835, 10062],
            [2824, 10050],
        ],
        thanks: "Thanks! I'm off back home!",
        isEmptyTo: player => hasMark(player, 'freedEadgar'),
        frees: player => marks(player, 'freedEadgar'),
    },
};
const LOCKED = 'rs:sound/locked';
/** loc_change(.., 3) */
const DOOR_STANDS = standsFor(3);
/** How long the lock is "already unlocked" to anybody. */
const UNLOCKED_FOR = 15;
const unlockedUntil = new Map<string, number>();
const IN_THE_CELL = 10;

export const unlocksCell: objectInteractionActionHandler = async ({ player, object }) => {
    const cell = CELLS[object.objectId];
    // Whoever slipped in as it stood open is let out without a key: there is no other way
    if (!onDoorAxis(player, object)) {
        await walkThroughDoor(player, object, cell.leaf, false);
        return;
    }
    const lock = `${player.instance.instanceId}:${object.objectId}`;
    if ((unlockedUntil.get(lock) ?? 0) > activeWorld.currentTick) {
        player.sendMessage('The door is already unlocked.');
        return;
    }
    if (!player.inventory.has(cell.key)) {
        player.playSound(LOCKED);
        // UNVERIFIED (CB-107): "this door", as recorded in 2025 (OSRS 740 t1745) and in Old School's transcript; Lost City has "the door"
        player.sendMessage('You need a key to unlock this door.');
        return;
    }
    // Whoever is called to an empty cell has him come back for it, and is not asked whether they need it
    const called = npcNear(player, cell.prisoner, IN_THE_CELL);
    if (called && cell.isEmptyTo(player)) {
        player.sendMessage('You have no need to do this.');
        return;
    }
    const prisoner =
        called ?? (await activeWorld.spawnNpc(cell.prisoner, cell.stands.copy(), 'EAST', 0, player.instance, { respawn: false }));
    if (!takeOne(player, cell.key)) {
        return;
    }
    player.playSound(LOCKED);
    cell.frees(player);
    player.sendMessage('You unlock the cell door.');
    unlockedUntil.set(lock, activeWorld.currentTick + UNLOCKED_FOR);
    void walksFree(prisoner, cell, () => void swingDoor(prisoner.instance, object, cell.leaf, (object.orientation + 1) & 3, DOOR_STANDS));
    await dialogue([player, { npc: prisoner, key: 'prisoner', minds: 'no' }], [prisoner => [Mood.happy, cell.thanks]]);
};

/** The other's key, held to a cell. */
export const triesKeyOnCell: itemOnObjectActionHandler = async action => {
    const { player, object, item } = action;
    if (item.itemId === gameId(CELLS[object.objectId].key)) {
        await unlocksCell(action as never);
        return;
    }
    player.sendMessage("This key doesn't open this door.");
};

/** On their way out already: whoever unlocks the cell meanwhile frees him too, and he walks on. */
const walking = new WeakSet<Npc>();

/** A tick after he is told, to his door, through it, and off to the way out in the south; back in his cell when his time has come. */
const walksFree = async (prisoner: Npc, { toDoor, away }: Cell, opensDoor: () => void): Promise<void> => {
    if (walking.has(prisoner)) {
        return;
    }
    walking.add(prisoner);
    const arrives = async ([x, y]: Tile): Promise<void> => {
        for (let tick = 0; tick < 40 && prisoner.exists && (prisoner.position.x !== x || prisoner.position.y !== y); tick++) {
            await activeWorld.ticks(1);
        }
    };
    await activeWorld.ticks(1);
    if (!prisoner.exists) {
        return;
    }
    prisoner.haltRandomMovement();
    walksBy(prisoner, [toDoor]);
    await arrives(toDoor);
    opensDoor();
    walksBy(prisoner, away);
    await arrives(away[away.length - 1]);
    if (prisoner.exists) {
        prisoner.kill(true);
    }
};
