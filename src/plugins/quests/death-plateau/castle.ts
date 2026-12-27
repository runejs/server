import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { COMBINATION, HAROLD, IN_BOX, IOU, Stage, TENZING, WayUp, goesFrom, stageOf, wayUpOf } from './stages';

/** The combination, the lock it is for, and the doors of the quest: quest_death.rs2. */
const KNOCK = 'rs:sound/knock_knock';
const NICE_DOOR = 'rs:sound/nicedoor_open';
const UNLOCKS = 'rs:sound/unlock_and_move';

/** The IOU, read: it is the combination's back. */
export const readsIou: itemInteractionActionHandler = async ({ player }) => {
    const read = await dialogue(
        [player],
        [
            player => [Mood.neutral, `The IOU says that Harold owes me some money.`],
            player => [Mood.shock, `Wait just a minute!`],
            player => [
                Mood.neutral,
                `The IOU is written on the back of the combination! The stupid guard had it in his back pocket all the time!`,
            ],
        ],
    );
    if (!read || !takeOne(player, IOU)) {
        return;
    }
    const FOUND = 'You have found the combination!';
    giveOrDrop(player, { itemId: gameId(COMBINATION), amount: 1 });
    goesFrom(player, Stage.hasIou, Stage.hasCombination);
    player.sendMessage(FOUND);
    await dialogue([player], [item => [COMBINATION, FOUND, IN_BOX]]);
};

/** The 435's handwritten scroll, eight lines. The words: runeweb.net's guide, kept on 31 December 2006 (Lost City's own note). */
export const SCROLL = 222;
export const ON_SCROLL = [
    '',
    'Red is North of Blue.',
    'Yellow is South of Purple.',
    'Green is North of Purple.',
    'Blue is West of Yellow.',
    'Purple is East of Red.',
    '',
    '',
];
export const readsCombination: itemInteractionActionHandler = ({ player }) => {
    ON_SCROLL.forEach((text, line) => player.modifyWidget(SCROLL, { childId: line + 1, text }));
    player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
};

/** Which ball belongs on which of the mechanism's six stones; the sixth, to the north-west, stays bare (tip.it's guide of May 2006 has the same). */
export const ORDER: Record<string, [x: number, y: number]> = {
    'rs:stone_ball:3110': [2894, 3562], // blue
    'rs:stone_ball:3111': [2895, 3562], // yellow
    'rs:stone_ball': [2894, 3563], // red
    'rs:stone_ball:3112': [2895, 3563], // purple
    'rs:stone_ball:3113': [2895, 3564], // green
};
const BALLS_LIE = 1000;

const lies = (player: Player, itemKey: string, [x, y]: [number, number]): boolean =>
    player.instance
        .getTileModifications(new Position(x, y, 0))
        .mods.worldItems.some(
            ({ itemId, owner, removed }) => itemId === gameId(itemKey) && !removed && (!owner || owner.isSamePerson(player)),
        );

export const placesBall: itemOnObjectActionHandler = ({ player, object, item }) => {
    const ball = Object.keys(ORDER).find(key => gameId(key) === item.itemId);
    if (!ball) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (!takeOne(player, ball)) {
        return;
    }
    player.instance.spawnWorldItem({ itemId: item.itemId, amount: 1 }, new Position(object.x, object.y, object.level), {
        owner: player,
        expires: BALLS_LIE,
    });
    if (stageOf(player) === Stage.hasCombination && Object.entries(ORDER).every(([key, stone]) => lies(player, key, stone))) {
        player.sendMessage('The equipment room door has unlocked.');
        goesFrom(player, Stage.hasCombination, Stage.unlockedDoor);
        player.playSound(UNLOCKS);
    }
};

const EQUIPMENT_ROOM_LEAF = 3744;
/** From inside it opens to anybody: whoever slipped in behind somebody else has no other way out. */
export const opensEquipmentRoom: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && stageOf(player) < Stage.unlockedDoor) {
        player.sendMessage('The door is locked.');
        return;
    }
    await walkThroughDoor(player, object, EQUIPMENT_ROOM_LEAF, entering, { sound: NICE_DOOR });
};

/** Somebody by the door speaks up: whether they were there, and heard out. */
const calls = async (player: Player, npcKey: string, within: number, tree: DialogueTree): Promise<boolean> => {
    const npc = npcNear(player, npcKey, within);
    return !!npc && (await dialogue([player, { npc, key: 'npc' }], tree));
};
const knocks = (player: Player): Promise<boolean> => {
    player.playSound(KNOCK);
    player.sendMessage('You knock on the door.');
    return dialogue([player], [text => `You knock on the door.`]);
};

const HAROLDS_LEAF = 1535;
/** Harold's room in the inn. The knock, his answer and the door are recorded (OSRS 3247 t36 to t44). */
export const opensHaroldsDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering) {
        if (stageOf(player) < Stage.askedEohric) {
            await dialogue([player], [player => [Mood.neutral, `I'd better not go into someone's bedroom without a reason!`]]);
            return;
        }
        if (!(await knocks(player)) || !(await calls(player, HAROLD, 7, [npc => [Mood.neutral, `Come in!`]]))) {
            return;
        }
    }
    await walkThroughDoor(player, object, HAROLDS_LEAF, entering, { sound: NICE_DOOR });
};

const TENZINGS_LEAF = 1532;
export const opensTenzingsDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = onDoorAxis(player, object);
    if (!leaving && wayUpOf(player) < WayUp.metTenzing) {
        const letsIn = wayUpOf(player) >= WayUp.heardOfSherpa;
        const heard =
            (await knocks(player)) &&
            (await calls(player, TENZING, 5, [
                npc => [Mood.angry, `No milk today! Thank you!`],
                ...(letsIn
                    ? [
                          player => [Mood.neutral, `I'm not the milkman, I need your help!`],
                          npc => [Mood.neutral, `Oh...OK. You'd better come in then.`],
                      ]
                    : []),
            ]));
        if (!heard || !letsIn) {
            return;
        }
    }
    await walkThroughDoor(player, object, TENZINGS_LEAF, leaving);
};

export const opensTenzingsBackDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = onDoorAxis(player, object);
    if (leaving && wayUpOf(player) < WayUp.hasMap) {
        await calls(player, TENZING, 5, [npc => [Mood.angry, `Where do you think you're going? This is private property!`]]);
        return;
    }
    await walkThroughDoor(player, object, TENZINGS_LEAF, leaving);
};
