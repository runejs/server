import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { poison } from '@plugins/combat/core/poison';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';
import { waitsThere } from '@plugins/quests/waits-there';
import { ASSISTANT } from './assistant';
import { GLASS, KEEP_KEY, LENS, MOULD, Stage, isDone, owns, stageOf, stateOf, update } from './stages';

/** The cavern between the reception and the dome, which the goblins have taken: its ladders, chests and keep. quest_itgronigen.rs2. */

// --- The ladders ---

export const Ladder = { toCavern: 2187, toReception: 2188, toDome: 2189, fromDome: 2190 } as const;
const [CLIMBS_DOWN, CLIMBS_UP] = [827, 828];
const IN_CAVERN = new Position(2420, 9459, 0);
const LADDERS: Record<number, { to: Position; movement: number }> = {
    [Ladder.toReception]: { to: new Position(2444, 3192, 0), movement: CLIMBS_UP },
    [Ladder.toDome]: { to: new Position(2440, 3165, 0), movement: CLIMBS_UP },
    [Ladder.fromDome]: { to: new Position(2423, 9438, 0), movement: CLIMBS_DOWN },
};

export const climbs = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { to, movement } = LADDERS[object.objectId];
    player.playAnimation(movement);
    if (await waitsThere(player, 0)) {
        player.teleport(to.copy());
    }
};

/** The one down from the reception: until the telescope is mended the assistant has a warning first, wherever he is in there. */
export const climbsToCavern = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!isDone(player)) {
        const isWarned = await dialogue(
            [player, { npc: ASSISTANT, key: 'assistant' }],
            [
                assistant => [Mood.neutral, `Take great care down there.\nRemember the goblins have taken over the cavern.`],
                player => [Mood.neutral, `Oh, okay thanks for the warning.`],
            ],
        );
        if (!isWarned) {
            return;
        }
    }
    player.playAnimation(CLIMBS_DOWN);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.teleport(IN_CAVERN.copy());
    if (stageOf(player) === Stage.notStarted) {
        player.sendMessage('You climb down the ladder.');
    }
};

// --- The chests ---

const [OPENS, SHUTS] = [536, 535];
const STANDS_OPEN_FOR = standsFor(300);
/** Shut and open: with a spider in it, a dose of antipoison, nothing, and the key. */
export const Chest = {
    spider: { shut: 2191, open: 2194 },
    antipoison: { shut: 2192, open: 2195 },
    empty: { shut: 2193, open: 2196 },
    key: { shut: 2197, open: 2198 },
} as const;
const KINDS = Object.values(Chest);

const turnsLid = async (
    { player, object }: ObjectInteractionAction,
    line: string,
    movement: number,
    sound: string,
    to: number,
): Promise<void> => {
    player.sendMessage(line);
    player.playAnimation(movement);
    player.playSound(sound);
    if (await waitsThere(player, 0)) {
        void showStage(player.instance, object, to, STANDS_OPEN_FOR);
    }
};
export const opensChest = (action: ObjectInteractionAction): Promise<void> => {
    const { open } = KINDS.find(({ shut }) => shut === action.object.objectId)!;
    return turnsLid(action, 'You open the chest.', OPENS, 'rs:sound/chest_open', open);
};
export const shutsChest = (action: ObjectInteractionAction): Promise<void> => {
    const { shut } = KINDS.find(({ open }) => open === action.object.objectId)!;
    return turnsLid(action, 'You close the chest.', SHUTS, 'rs:sound/chest_close', shut);
};
const fallsShut = ({ player, object }: ObjectInteractionAction, { shut }: { shut: number }): void =>
    void showStage(player.instance, object, shut, STANDS_OPEN_FOR);

/** dungeonspider, for 500 ticks at the most; its bite is poison at 15. */
const SPIDER = 'rs:poison_spider:1009';
const SPIDER_STAYS = standsFor(500);
const BITE = 15;
export const findsSpider = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    player.sendMessage('You search the chest.');
    player.sendMessage('The chest contains a poisonous spider.');
    poison(player, BITE);
    fallsShut(action, Chest.spider);
    const at = freeTileAround(player, player.position, 0, 1) ?? player.position.copy();
    const spider = await activeWorld.spawnNpc(SPIDER, at, 'SOUTH', 0, player.instance, { respawn: false });
    void schedule(SPIDER_STAYS).then(() => {
        if (spider.exists && !isDying(spider)) {
            spider.despawn();
        }
    });
    turnOn(spider, player);
};

const NO_ROOM = "But you don't have space to carry it.";
export const findsAntipoison = (action: ObjectInteractionAction): void => {
    const { player } = action;
    player.sendMessage('You search the chest.');
    player.sendMessage('The chest contains some antipoison.');
    fallsShut(action, Chest.antipoison);
    if (!player.giveItem({ itemId: gameId('rs:antipoison_1'), amount: 1 })) {
        player.sendMessage(NO_ROOM);
    }
};

export const findsNothing = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You search the chest.');
    player.sendMessage('The chest contains nothing.');
};

export const findsKey = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (owns(player, KEEP_KEY)) {
        player.sendMessage('You already have a keep key.');
        player.sendMessage('Another one will be of no use.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("There's a key in there, but you don't have space to carry it.");
        return;
    }
    if (await dialogue([player], [item => [KEEP_KEY, `You find a keep key.`, { scale: 250 }]])) {
        fallsShut(action, Chest.key);
        giveOrDrop(player, { itemId: gameId(KEEP_KEY), amount: 1 });
    }
};

// --- The keep ---

export const GATE = { left: 2200, right: 2199, leftOpen: 1562, rightOpen: 1563 } as const;
const GATE_SOUND = 'rs:sound/iron_door_open';
export const GUARD = 'rs:goblin_guard';
const GUARDS_WITHIN = 8;

/** Unless he has another to fight already. */
const setsUpon = (guard: Npc, player: Player): void => {
    const { target } = combatStateOf(guard);
    if (!target || target === player) {
        turnOn(guard, player);
    }
};

/**
 * In or out of the keep, whose guard stands before it: he need not be killed.
 *
 * UNVERIFIED (MF-198): so in Classic and Lost City; the guide of 2007 has him killed first, and does not say that one must.
 */
const goesThroughGate = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const goesOut = onDoorAxis(player, object);
    const guard = nearestTo(player.position, player, GUARD, GUARDS_WITHIN);
    if (guard) {
        setsUpon(guard, player);
    }
    await walkThroughDoubleDoor(player, object, GATE, goesOut, GATE_SOUND);
    if (!goesOut) {
        await dialogue([player], [player => [Mood.neutral, `I'd better be quick,\nthere may be more guards about.`]]);
    }
};
export const opensGate = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, object } = action;
    if (!onDoorAxis(player, object) && !stateOf(player).gateIsOpen) {
        player.sendMessage('The gate is locked.');
        return;
    }
    await goesThroughGate(action);
};
export const unlocksGate = async (action: ItemOnObjectAction): Promise<void> => {
    const { player } = action;
    if (!stateOf(player).gateIsOpen && player.removeFirstItem(KEEP_KEY) !== -1) {
        update(player, { gateIsOpen: true });
        player.sendMessage('The gate unlocks.');
        player.sendMessage('The key is useless now. You discard it.');
    }
    await goesThroughGate(action);
};

export const talkToGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const heard = await dialogue(
        [player, { npc, key: 'guard' }],
        [guard => [Mood.goblinchat, `What are you doing here?\nThis is our domain now. Begone foul human!`]],
    );
    if (heard && npc.exists) {
        setsUpon(npc, player);
    }
};

export const SACK = 2212;
export const searchesSack = ({ player }: ObjectInteractionAction): void => {
    if (owns(player, MOULD)) {
        player.sendMessage('You already have this lens mould.');
        player.sendMessage('Another one will be of no use.');
        return;
    }
    player.sendMessage('Underneath the sack you find a peculiar mould.');
    giveOrDrop(player, { itemId: gameId(MOULD), amount: 1 });
};

/** Jagex's manual, article 1819. Lost City's script never asks it. UNVERIFIED (MF-198): the words to who has less, the game's own of other glass. */
const LEVEL = 10;
export const castsLens = async ({ player }: ItemOnItemAction): Promise<void> => {
    if (player.inventory.has(LENS)) {
        player.sendMessage('You already have a lens made.');
        return;
    }
    if (player.skills.getLevel('crafting') < LEVEL) {
        void player.sendMessage(`You need a Crafting level of ${LEVEL} to make a lens.`, true);
        return;
    }
    if (player.removeFirstItem(GLASS) === -1) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(LENS), amount: 1 });
    await dialogue([player], [item => [LENS, `It has produced a small convex glass disc.`, { scale: 250 }]]);
};
