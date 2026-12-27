import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { random, randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { directionOf } from '@plugins/skills/agility/obstacles';
import { OUTER_DOOR_EXPERIENCE, chanceOf } from './deeds';
import { Varbit, doors } from './game';
import { levelFor } from './rooms';

/**
 * The four doors in the pyramid's walls in Sophanem, a hundred of them searched in the recordings 1857, 552, 549 and 1843: north, east, south and west. Behind
 * one the Guardian Mummy, behind the others an empty tomb each.
 */
export const OUTER_DOORS = ['rs:object/16543', 'rs:object/16544', 'rs:object/16545', 'rs:object/16546'];
/** From the pyramid outward at each of them. */
const AWAY: [dx: number, dy: number][] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
];
/** The mummy's first. */
const TOMBS = [new Position(1934, 4420, 3), new Position(1968, 4450, 3), new Position(1934, 4450, 2), new Position(1968, 4420, 2)];
const MUMMYS = 0;

const Seq = { SEARCHES: 832, THROWN_BACK: 846, HAND_COMES_OUT: 4339 };
const Sound = { STONE: 'rs:sound/ntk_stone_door_locked', HAND: 'rs:sound/ntk_door_with_mummy', THROWN: 'rs:sound/wall_crushed' };
const HAND_HEARD = 5;
const Door = { SHUT: 0, HAND: 1, OPEN: 2 };
const STARS = { id: 245, height: 124 };
const THROWN = { from: 10, to: 30 };
/** The one recorded hand took 3. */
const HAND_TAKES = [1, 3] as const;

/**
 * Once in the recordings (1857, t20805) the mummy's door did not open: a hand came out of it.
 *
 * UNVERIFIED (PP-22): how much it takes, of which there is the one blow of 3. More of them on film or recorded would settle it.
 */
const handComesOut = async ({ player, object }: ObjectInteractionAction, door: number): Promise<void> => {
    const [dx, dy] = AWAY[door];
    setVarbit(player, Varbit.OUTER_DOORS[door], Door.HAND);
    player.instance.animateGameObject(object, Seq.HAND_COMES_OUT);
    const at = new Position(object.x, object.y, object.level);
    activeWorld.playLocationSound(at, player.instance.instanceId, Sound.HAND, 1, HAND_HEARD, HAND_HEARD);
    await player.delayManager.scriptDelay(1);
    player.sendMessage('A mysterious bandaged hand punches you away from the door.  Ouch!');
    const { x, y, level } = player.position;
    player.exactMove(new Position(x + 2 * dx, y + 2 * dy, level), THROWN.to, directionOf(-dx, -dy), false, THROWN.from);
    player.playAnimation({ id: Seq.THROWN_BACK, delay: THROWN.from });
    player.playSound(Sound.THROWN);
    await player.delayManager.scriptDelay(0);
    player.playGraphics(STARS);
    await player.delayManager.scriptDelay(3);
    setVarbit(player, Varbit.OUTER_DOORS[door], Door.SHUT);
    dealDamage(player, { damage: randomBetween(...HAND_TAKES), atOnce: true });
};

/**
 * UNVERIFIED (PP-19): that a door of the pyramid asks for its level in the words a chamber's does; the level is Jagex's manual's (2701, 21 October 2006). A film or
 * recording of somebody under 21 at one would settle it.
 */
const isTooHard = async (player: Player): Promise<boolean> => {
    if (player.skills.getLevel('thieving') >= levelFor(0)) {
        return false;
    }
    await dialogue([player], [text => `You require a Thieving skill of ${levelFor(0)} to open this door.`]);
    return true;
};

export const searchesDoor = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, object } = action;
    const door = OUTER_DOORS.indexOf(`rs:object/${object.objectId}`);
    if (door === -1 || (await isTooHard(player))) {
        return;
    }
    player.sendMessage('You use your thieving skills to search the stone panel.');
    player.playAnimation(Seq.SEARCHES);
    player.playSound(Sound.STONE);
    await player.delayManager.scriptDelay(0);
    player.playAnimation(Seq.SEARCHES);
    await player.delayManager.scriptDelay(0);
    player.playAnimation(Seq.SEARCHES);
    player.playSound(Sound.STONE);
    await player.delayManager.scriptDelay(0);
    const tomb = doors.tombBehind(door, activeWorld.currentTick);
    if (tomb === MUMMYS) {
        if (random() >= chanceOf('outerDoor', 0, player.skills.getLevel('thieving'))) {
            await handComesOut(action, door);
            return;
        }
        player.skills.addExp('thieving', OUTER_DOOR_EXPERIENCE);
        setVarbit(player, Varbit.OUTER_DOORS[door], Door.OPEN);
    }
    player.sendMessage(tomb === MUMMYS ? 'You find a door! You open it successfully.' : 'You find a door! You open it.');
    player.teleport(TOMBS[tomb].copy());
};
