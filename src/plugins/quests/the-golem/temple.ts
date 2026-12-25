import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type GolemState, STATUETTE, Stage, carries, nothingInteresting, setStage, stageOf, stateOf, update } from './stages';

/**
 * The temple under Uzer: its stairs, the four statuettes, the door they open, and the demon's throne room beyond it. Everything that
 * changes there changes by varp 437, for each player alone. golem_statuette.rs2 and quest_golem.rs2; tiles and ticks as recorded.
 */
const BELOW = new Position(2721, 4886, 0);
const IN_THE_RUINS = new Position(3491, 3090, 0);
const THRONE_ROOM = new Position(2720, 4884, 2);
/** Lost City has 2713,4913; both recordings land here (3333 t1131, 1788 t4281). */
const BEFORE_THE_DOOR = new Position(2721, 4911, 0);

const TURN_SOUND = 'rs:sound/turn_statue';
const DOOR_SOUND = 'rs:sound/golem_demondoor';
/** golem_door_open. */
const DOOR_OPENS = 1909;
const DOOR = { id: 6310, at: new Position(2720, 4912, 0) };

export const climbDown: objectInteractionActionHandler = ({ player }) => {
    update(player, { seenBelow: true });
    player.teleport(BELOW.copy());
};

export const climbUp: objectInteractionActionHandler = ({ player }) => {
    player.teleport(IN_THE_RUINS.copy());
};

type Alcove = 'a' | 'b' | 'c' | 'd';
const LEFT = 1;
/** The missing one's alcove can look empty too, so its right is 2. */
const rightOf = (alcove: Alcove): number => (alcove === 'd' ? 2 : 0);

const isThePattern = ({ a, b, c, d }: GolemState): boolean => a === LEFT && b === LEFT && c === rightOf('c') && d === rightOf('d');

export const insertStatuette: itemOnObjectActionHandler = ({ player }) => {
    if (stageOf(player) >= Stage.statuetteInserted) {
        // UNVERIFIED (CQ-103): Old School's transcript has the words
        player.sendMessage('There is already a statuette in the alcove.');
        return;
    }
    if (stageOf(player) !== Stage.knowsOfStatuette || player.removeFirstItem(STATUETTE) === -1) {
        nothingInteresting(player);
        return;
    }
    player.sendMessage('You insert the statuette into the alcove.');
    update(player, { d: LEFT });
    setStage(player, Stage.statuetteInserted);
};

const doorOpens = (player: Player): void => {
    // The door is the open one before it moves (3333 t1031, 1788 t4265)
    setStage(player, Stage.doorOpen);
    player.sendMessage('The door grinds open.');
    const { object } = activeWorld.findObjectAtLocation(player, DOOR.id, DOOR.at);
    if (object) {
        player.outgoingPackets.animateLocationObject(object, DOOR.at, DOOR_OPENS);
    }
    player.playSound(DOOR_SOUND);
};

export const turnStatuette =
    (alcove: Alcove): objectInteractionActionHandler =>
    ({ player }) => {
        if (stageOf(player) >= Stage.doorOpen) {
            player.sendMessage('The statuette is now locked in place.');
            return;
        }
        const state = stateOf(player);
        const turnsLeft = state[alcove] !== LEFT;
        player.sendMessage(`You turn the statuette to the ${turnsLeft ? 'left' : 'right'}.`);
        const turned = { ...state, [alcove]: turnsLeft ? LEFT : rightOf(alcove) };
        update(player, turned);
        player.playSound(TURN_SOUND);
        if (isThePattern(turned)) {
            doorOpens(player);
        }
    };

export const openDoor: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage("You can't find any way to open the door.");
};

export const enterDoor: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You step into the portal.');
    player.teleport(THRONE_ROOM.copy());
    if (stageOf(player) === Stage.doorOpen) {
        setStage(player, Stage.enteredPortal);
        player.sendMessage('This room is dominated by a colossal horned skeleton!');
    }
};

export const enterPortal: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You step into the portal.');
    player.teleport(BEFORE_THE_DOOR.copy());
};

export const HAMMER = 'rs:hammer';
export const CHISEL = 'rs:chisel';
/** Two of each. */
const GEMS = ['rs:ruby', 'rs:emerald', 'rs:sapphire'];
const EACH = 2;
const PRISE_SOUND = 'rs:sound/pick';

export const priseGems: itemOnObjectActionHandler = async ({ player, item }) => {
    if (stateOf(player).gems) {
        player.sendMessage('You have already removed the gems from the throne.');
        return;
    }
    if (!carries(player, CHISEL) || !carries(player, HAMMER)) {
        const [held, wanted] = item.itemId === gameId(HAMMER) ? ['hammer', 'chisel'] : ['chisel', 'hammer'];
        player.sendMessage(`You'll need a ${wanted} as well as a ${held} to get the gems.`);
        return;
    }
    if (player.inventory.getOpenSlotCount() < GEMS.length * EACH) {
        player.sendMessage("You don't have enough free space to remove all six gems.");
        return;
    }
    update(player, { gems: true });
    player.playSound(PRISE_SOUND);
    for (const gem of GEMS) {
        for (let given = 0; given < EACH; given++) {
            player.giveItem(gem);
        }
    }
    await dialogue([player], [item => [GEMS[0], `You prise the gems from the demon's throne.`]]);
};
