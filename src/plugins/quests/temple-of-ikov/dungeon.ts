import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { CacheRef } from '@engine/config/cache-refs';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { ICE_ARROWS, IN_BOX, LEVER, LUCIENS_PENDANT, QUEST_ID, SHINY_KEY, Stage, goesFrom, stageOf } from './stages';

/** The doors, levers and chests: ikov_dungeon.rs2 and quest_ikov.rs2. */
export const Loc = {
    /** The gates of the chamber of fear, and those that the lever in its bracket opens. */
    fearLeft: 94,
    fearRight: 95,
    southLeft: 89,
    southRight: 90,
    leverDoor: 92,
    shinyKeyDoor: 99,
    luciensDoor: 102,
    bracket: 86,
    leverInBracket: 87,
    leverPulled: 88,
    trapLever: 91,
    trapdoor: 100,
    trapLadder: 101,
    chestShut: 103,
    chestOpen: 104,
} as const;

const GRATE = 'rs:sound/grate_open';
const LOCKED = 'rs:sound/locked';
const LEVER_SOUND = 'rs:sound/lever';
const LEVER_DOWN = 834;
const STUMBLE_BACK = 846;
const NORTH = 0;

/** Thrown back a step to the south, out of a door. */
export const stumblesBack = (player: Player): void => {
    const { x, y, level } = player.position;
    player.playAnimation({ id: STUMBLE_BACK, delay: 30 });
    player.exactMove(new Position(x, y - 1, level), 56, NORTH, false, 30);
};

export const opensGateOfFear = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const entering = onDoorAxis(player, object);
    if (!entering && !player.isItemEquipped(LUCIENS_PENDANT)) {
        player.sendMessage('As you reach to open the door a great terror overcomes you!');
        stumblesBack(player);
        return;
    }
    const leaves = { left: Loc.fearLeft, right: Loc.fearRight, leftOpen: 1562, rightOpen: 1563 };
    await walkThroughDoubleDoor(player, object, leaves, entering, GRATE);
};

/** The gate to the ice spiders, open for good to whoever has pulled the lever in the bracket beside it. */
const southGateIsOpen = (player: Player): boolean => player.getQuest(QUEST_ID).metadata.openedSouthGate === true;
export const opensSouthGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const entering = onDoorAxis(player, object);
    if (entering && !southGateIsOpen(player)) {
        await dialogue([player], [text => `The door won't open!`]);
        return;
    }
    const leaves = { left: Loc.southLeft, right: Loc.southRight, leftOpen: 1562, rightOpen: 1563 };
    await walkThroughDoubleDoor(player, object, leaves, entering, GRATE);
};

const LEVER_STANDS = standsFor(200);
export const fitsLever = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    if ((await dialogue([player], [text => `You fit the lever into the bracket.`])) && player.removeFirstItem(LEVER) !== -1) {
        void showStage(player.instance, object, Loc.leverInBracket, LEVER_STANDS);
    }
};

const CLUNKS = 3;
export const pullsLever = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(LEVER_DOWN);
    player.playSound(LEVER_SOUND);
    void showStage(player.instance, object, Loc.leverPulled, standsFor(20));
    for (let clunk = 0; clunk < CLUNKS; clunk++) {
        if (!(await waitsThere(player, 0))) {
            return;
        }
        player.playSound(LOCKED);
    }
    if (await waitsThere(player, 0)) {
        player.getQuest(QUEST_ID).metadata.openedSouthGate = true;
        await dialogue([player], [text => `You hear the clunking of some hidden machinery.`]);
    }
};

const FALLS = 768;
const STUMBLE = 'rs:sound/stumble_loop';
const IN_TRAP = new Position(2682, 9855, 0);
const FALL_HURTS = 20;
const OUT_OF_TRAP = new Position(2665, 9849, 0);

const fallsIntoTrap = async (player: Player): Promise<void> => {
    await pDelay(0);
    player.playSound(STUMBLE, 10);
    player.playAnimation(FALLS);
    await pDelay(0);
    player.teleport(IN_TRAP.copy());
    await pDelay(1);
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    player.overhead('Ouch!');
    player.teleport(new Position(IN_TRAP.x, IN_TRAP.y - 1, IN_TRAP.level));
    await pDelay(2);
    if (activeWorld.playerOnline(player) && !isDying(player)) {
        dealDamage(player, { damage: FALL_HURTS, unowned: true, atOnce: true });
    }
};

/** The lever that opens the way on, with a trap in it until it is found. */
export const pullsTrapLever = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        goesFrom(player, Stage.disabledTrap, Stage.pulledLever);
        player.playAnimation(LEVER_DOWN);
        await pDelay(0);
        void showStage(player.instance, object, Loc.leverPulled, standsFor(6));
        player.playSound(LEVER_SOUND);
        if (stageOf(player) < Stage.disabledTrap) {
            await fallsIntoTrap(player);
        }
    });

const THIEVING_NEEDED = 42;
export const searchesTrapLever = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(LEVER_DOWN);
    if (player.skills.getLevel('thieving') < THIEVING_NEEDED || stageOf(player) >= Stage.beatWarrior) {
        await dialogue([player], [text => `You find nothing.`]);
        return;
    }
    goesFrom(player, Stage.started, Stage.disabledTrap);
    await dialogue([player], [text => `You find a trap on the lever! You disable the trap.`]);
};

export const climbsOutOfTrap = ({ player }: ObjectInteractionAction): void => {
    player.teleport(OUT_OF_TRAP.copy());
};

/** The film sCl0GprumNE (2 April 2007), 4:11 and 4:42, at the one under the lever. */
export const triesTrapdoor = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage("You try to open the trapdoor but it won't budge!");
    player.sendMessage('It looks like the trapdoor can only be opened from the other side.');
};

/** What one of the plain doors asks of whoever would open it, and what happens to who has it not. */
const plainDoor =
    (leaf: number, mayPass: (player: Player) => boolean, refuses: string, sound?: CacheRef) =>
    async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
        if (mayPass(player)) {
            await walkThroughDoor(player, object, leaf, onDoorAxis(player, object));
            return;
        }
        player.sendMessage(refuses);
        if (sound) {
            player.playSound(sound);
        }
    };
export const opensLeverDoor = plainDoor(1535, player => stageOf(player) >= Stage.pulledLever, `The door won't open.`);
export const opensShinyKeyDoor = plainDoor(1532, player => player.inventory.has(SHINY_KEY), 'The door is locked.', LOCKED);
export const opensLuciensDoor = plainDoor(1538, player => stageOf(player) >= Stage.started, `The door won't open. No one seems to be in.`);

const CHESTS = 6;
const MOST_ARROWS = 5;
const FOUND = 'rs:sound/found_ice_arrows';
const STAYS_OPEN = standsFor(300);
const LID = { opens: { animation: 536, sound: 'rs:sound/chest_open' }, shuts: { animation: 535, sound: 'rs:sound/chest_close' } } as const;
/** In the order of Lost City's list. */
const CHESTS_AT = ['2710,9850', '2719,9838', '2729,9850', '2747,9848', '2738,9835', '2745,9821'];

const turnsLid = async ({ player, object }: ObjectInteractionAction, way: keyof typeof LID): Promise<void> => {
    const { animation, sound } = LID[way];
    player.playAnimation(animation);
    player.playSound(sound);
    if (await waitsThere(player, 0)) {
        void showStage(player.instance, object, way === 'opens' ? Loc.chestOpen : Loc.chestShut, STAYS_OPEN);
    }
};
export const opensChest = (action: ObjectInteractionAction): Promise<void> => turnsLid(action, 'opens');
export const shutsChest = (action: ObjectInteractionAction): Promise<void> => turnsLid(action, 'shuts');

/** One of the six has arrows at a time, for each player another, and as they are found another again. */
export const searchesChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { metadata } = player.getQuest(QUEST_ID);
    metadata.arrowsIn ??= randomBetween(0, CHESTS - 1);
    if (CHESTS_AT[metadata.arrowsIn] !== `${object.x},${object.y}`) {
        player.sendMessage('You search the chest, but find nothing.');
        return;
    }
    const amount = randomBetween(1, MOST_ARROWS);
    giveOrDrop(player, { itemId: gameId(ICE_ARROWS), amount });
    player.playSound(FOUND);
    metadata.arrowsIn = randomBetween(0, CHESTS - 1);
    await dialogue([player], [item => [ICE_ARROWS, amount === 1 ? `You found an ice arrow!` : `You found some ice arrows!`, IN_BOX]]);
};
