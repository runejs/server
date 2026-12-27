import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { dialogue } from '@engine/world/actor/dialogue';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { DOOR_SWING_TICKS, INVISIBLE_WALL, onDoorAxis, onTheirTurn, stepThrough } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { FLOCKS, Sheep, Stage, setSheep, stageOf, wearsSuit } from './stages';

/** The enclosure's gate and its incinerator: Lost City 377's sheepherder_gate.rs2 and sheepherder_furnace.rs2. */
export const Loc = { left: 166, right: 167, leftOpen: 49, rightOpen: 50, incinerator: 165 } as const;
const GATE = { x: 2594, left: 3362, right: 3361 };

/** The instances whose gate stands open, so that a second player does not open it again. */
const standingOpen = new WeakSet<WorldInstance>();

/** Both leaves swing in, one behind the other along the fence, as a farm's gate does. */
const swings = async (instance: WorldInstance, { type, orientation }: LandscapeObject): Promise<void> => {
    if (standingOpen.has(instance)) {
        return;
    }
    standingOpen.add(instance);
    const leaf = (objectId: number, x: number, y: number, turned: number): LandscapeObject => ({
        objectId,
        x,
        y,
        level: 0,
        type,
        orientation: turned,
    });
    const shut = [leaf(Loc.left, GATE.x, GATE.left, orientation), leaf(Loc.right, GATE.x, GATE.right, orientation)];
    const open = [
        ...shut.map(({ x, y }) => leaf(INVISIBLE_WALL, x, y, orientation)),
        leaf(Loc.leftOpen, GATE.x + 1, GATE.left, 1),
        leaf(Loc.rightOpen, GATE.x + 2, GATE.left, 1),
    ];
    shut.forEach(object => instance.hideGameObject(object));
    open.forEach(object => instance.spawnGameObject(object));
    await schedule(DOOR_SWING_TICKS);
    // The walls first: on the gate's own tiles, removing them after would remove the gate too
    open.forEach(object => instance.despawnGameObject(object));
    shut.forEach(object => instance.showGameObject(object));
    standingOpen.delete(instance);
};

/** Out of it goes anybody; into it whoever is on the quest and wears the suit. */
export const goesThroughGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (onDoorAxis(player, object)) {
        if (stageOf(player) === Stage.notStarted) {
            await dialogue([player], [text => `This is a restricted area.\nYou cannot enter without protective clothing.`]);
            return;
        }
        if (!wearsSuit(player)) {
            await dialogue(
                [player],
                [player => [Mood.neutral, `It doesn't look very safe in there. I'm not going in without decent protective clothing.`]],
            );
            return;
        }
    }
    const inwards = player.position.x <= object.x;
    await onTheirTurn(player);
    // Of the same leaves at Hemenster it is recorded (OSRS 1694 t1480, with these two ticks open); Lost City has a door's
    player.playSound(soundIds.openGate);
    void swings(player.instance, object);
    stepThrough(player, new Position(object.x + (inwards ? 1 : 0), object.y, object.level));
    await player.delayManager.scriptDelay(0);
};

/** human_furnace. */
const FEEDS_FURNACE = 899;
const FURNACE = 'rs:sound/furnace';
/** p_delay(3). */
const BURNS = 3;

export const BONES = FLOCKS.map(({ bones }) => bones);
/** What a smith or a potter would put into a furnace: Lost City's category 91. */
export const ORES = [
    'clay',
    'copper_ore',
    'tin_ore',
    'iron_ore',
    'silver_ore',
    'gold_ore',
    'mithril_ore',
    'adamantite_ore',
    'runite_ore',
    'coal',
    'blurite_ore',
    'rune_essence',
].map(ore => `rs:${ore}`);

export const refusesOre = ({ player }: ItemOnObjectAction): Promise<boolean> =>
    dialogue([player], [text => `This is a special incinerator for hazardous waste.\nIt is not suitable for crafting or smithing.`]);

export const burnsBones = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const flock = FLOCKS.find(({ bones }) => bones === findItem(item.itemId)?.key);
    if (!flock || player.removeFirstItem(flock.bones) === -1) {
        return;
    }
    player.playAnimation(FEEDS_FURNACE);
    player.playSound(FURNACE);
    player.sendMessage('You put the remains into the furnace.');
    // With the bones, not with the dust: whoever leaves in between has burnt them too
    setSheep(player, flock, Sheep.burnt);
    await player.delayManager.scriptDelay(BURNS);
    player.sendMessage('The remains burn to dust.');
};
