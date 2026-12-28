import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { DOOR_SWING_TICKS, INVISIBLE_WALL } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';
import { queenComes } from './queen';
import { Item, Stage, comesTo, notes, notesOf, says, stageOf } from './stages';

/** The door of Rashiliyia's tomb, which the skeletons carved on it open for three bones: quest_zombiequeen.rs2 (`_zqtombdoor`). */

const Y = 9480;
const LEAVES = { left: { x: 2892, id: 2246 }, right: { x: 2893, id: 2247 } };
/** Each leaf by how many bones it has: the second goes into the left as well, the third into the right. */
const FACES = [
    [2246, 2247],
    [2248, 2247],
    [2249, 2247],
    [2249, 2250],
] as const;
export const SKELETONS_DOORS = [2246, 2247, 2248, 2249, 2250];
const STANDING_OPEN = [
    { objectId: 2251, x: LEAVES.left.x, orientation: 0 },
    { objectId: 2252, x: LEAVES.right.x, orientation: 2 },
];
const SHOWN_FOR = standsFor(50);
const LAYS_DOWN = 832;
const QUEEN_AFTER = 6;

const wall = (objectId: number, x: number, y: number, orientation: number): LandscapeObject =>
    ({ objectId, x, y, level: 0, type: 0, orientation }) as LandscapeObject;
const becomes = ({ instance }: Player, [left, right]: readonly [number, number], ticks: number): void => {
    void showStage(instance, wall(LEAVES.left.id, LEAVES.left.x, Y, 1), left, ticks);
    void showStage(instance, wall(LEAVES.right.id, LEAVES.right.x, Y, 1), right, ticks);
};
const bonesIn = (player: Player): number => (stageOf(player) >= Stage.unlockedTomb ? 3 : (notesOf(player).bones ?? 0));

const goesThrough = async (player: Player, x: number): Promise<void> => {
    const { instance } = player;
    const isOutside = player.position.y <= Y;
    player.playSound('rs:sound/coffin_open');
    player.teleport(new Position(x, isOutside ? Y + 1 : Y, 0));
    becomes(player, [INVISIBLE_WALL, INVISIBLE_WALL], DOOR_SWING_TICKS);
    const open = STANDING_OPEN.map(leaf => wall(leaf.objectId, leaf.x, Y + 1, leaf.orientation));
    open.forEach(leaf => instance.spawnGameObject(leaf));
    await schedule(DOOR_SWING_TICKS);
    open.forEach(leaf => instance.despawnGameObject(leaf));
};

const queenWaits = async (player: Player): Promise<void> => {
    await schedule(QUEEN_AFTER);
    if (player.inWorld) {
        await queenComes(player);
    }
};
export const opensSkeletonsDoor = ({ player, object }: ObjectInteractionAction): void => {
    void queenWaits(player);
    if (stageOf(player) < Stage.unlockedTomb) {
        player.sendMessage('This door is completely sealed, it is very ornately carved.');
        return;
    }
    void goesThrough(player, object.x);
};

const RECESSES = ['There are three recesses.', 'There are two recesses.', 'There is one recess.'];
export const searchesSkeletonsDoor: objectInteractionActionHandler = async ({ player }) => {
    void queenComes(player);
    const bones = bonesIn(player);
    becomes(player, FACES[bones], SHOWN_FOR);
    await says(
        player,
        bones === 3
            ? `The door is ornately carved with depictions of skeletal warriors. All the skeletons are complete. It looks as if you walk through this door.`
            : `The door is ornately carved with depictions of skeletal warriors. You notice that some of the skeletal warriors depictions are not complete. Instead, there are recesses where some of the bones should be. ${RECESSES[bones]}`,
    );
};

export const givesBone = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    void queenComes(player);
    if (bonesIn(player) === 3) {
        player.sendMessage('There are no more recesses to fill, you filled them all.');
        return;
    }
    player.playAnimation(LAYS_DOWN);
    if (!(await waitsThere(player, 0)) || player.removeFirstItem(Item.bones) === -1) {
        return;
    }
    const bones = bonesIn(player) + 1;
    notes(player, { bones });
    player.sendMessage(`You carefully place ${bones === 1 ? 'a' : 'another'} bone in the door...`);
    becomes(player, FACES[bones], SHOWN_FOR);
    if (bones < 3) {
        const left = bones === 1 ? 'There are two recesses left now.' : 'There is just one recess left now.';
        await dialogue([player], [item => [Item.bones, `You place the bone into the skeletal door and it fits. ${left}`]]);
        // Both games, not Lost City
        player.sendMessage('You fit the bone into the recess.');
        return;
    }
    comesTo(player, Stage.unlockedTomb);
    player.sendMessage('You fit the last bone into the recess.');
    const at = player.position.copy();
    await dialogue(
        [player],
        [
            item => [
                Item.bones,
                `You place the bone into the last recess on the skeletal door and it fits. All the recesses are filled...`,
            ],
            text =>
                `The door seems to change slightly. Two depictions of skeletal warriors turn their heads towards you. They are alive! The Skeletons wrench themselves free of the door. Stepping out of the door, with grinning teeth they push the huge doors open.`,
        ],
    );
    if (player.inWorld && player.position.equals(at)) {
        await goesThrough(player, object.x);
    }
};
