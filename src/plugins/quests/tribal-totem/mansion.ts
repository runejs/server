import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { darken, lighten } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { fallDamage, onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { THIEVING_NEEDED, TOTEM, finds, hasFound, hasTotem } from './stages';

/**
 * Lord Handelmort's mansion: the lock, the stairs and the chest, quest_totem.rs2. The words are in a later game's transcript too, but for one. UNVERIFIED
 * (CQ-116): the ticks, movements and sounds, Lost City's alone.
 */
export const LOCKED_DOOR = 2705;
export const STAIRS = 2711;
export const CHEST = { shut: 2709, open: 2710 } as const;

const LEAF = 1532;

/** The window of the lock: four letters, a button to either side of each, and Enter. */
export const LOCK = { widgetId: 369, letters: [42, 43, 44, 45], back: [46, 48, 50, 52], forth: [47, 49, 51, 53], enter: 55 } as const;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** His middle name, which the guide to Ardougne has. */
const COMBINATION = 'KURT';

/**
 * The letters each player has turned the lock to, AAAA whenever it is opened. That the letter shown and the one meant can part in Old School is
 * a fault there, and not made here.
 */
const turnedTo = new WeakMap<Player, number[]>();

const showLetter = (player: Player, place: number, letter: number): void =>
    player.modifyWidget(LOCK.widgetId, { childId: LOCK.letters[place], text: ALPHABET[letter] });

export const triesLockedDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (hasFound(player, 'openedLock')) {
        await walkThroughDoor(player, object, LEAF, onDoorAxis(player, object));
        return;
    }
    const letters = LOCK.letters.map(() => 0);
    turnedTo.set(player, letters);
    letters.forEach((letter, place) => showLetter(player, place, letter));
    player.interfaceState.openWidget(LOCK.widgetId, { slot: 'screen', multi: false });
};

const entersCombination = (player: Player, letters: number[]): void => {
    player.interfaceState.closeAllSlots();
    if (letters.map(letter => ALPHABET[letter]).join('') !== COMBINATION) {
        player.sendMessage('This combination is incorrect.');
        return;
    }
    player.sendMessage('The combination seems correct!');
    finds(player, 'openedLock');
};

export const pressesLock = ({ player, buttonId }: ButtonAction): void => {
    const letters = turnedTo.get(player);
    if (!letters) {
        return;
    }
    if (buttonId === LOCK.enter) {
        entersCombination(player, letters);
        return;
    }
    const isForth = (LOCK.forth as readonly number[]).includes(buttonId);
    const place = (isForth ? LOCK.forth : LOCK.back).findIndex(button => button === buttonId);
    letters[place] = (letters[place] + (isForth ? 1 : ALPHABET.length - 1)) % ALPHABET.length;
    showLetter(player, place, letters[place]);
};

const FOOT_OF_STAIRS = new Position(2631, 3325, 0);
const TOP_OF_STAIRS = new Position(2631, 3321, 1);
/** The sewers below, out of which a ladder leads up south of the house. */
const BELOW_TRAP = new Position(2640, 9719, 0);
const CLICK = 'rs:sound/locked';
/** How far round the house a way to the foot of its stairs goes. */
const ROUND_THE_STAIRS = 16;

/** Whoever goes up or looks for traps goes to their foot first, from whatever side they came. */
const goesToTheirFoot = async (player: Player): Promise<void> => {
    await tick();
    const { x, y } = player.position;
    const steps = Math.max(Math.abs(x - FOOT_OF_STAIRS.x), Math.abs(y - FOOT_OF_STAIRS.y));
    player.pathfinding.walkTo(FOOT_OF_STAIRS, { pathingSearchRadius: ROUND_THE_STAIRS });
    await pDelay(steps + 1);
};

export const climbsStairs = ({ player }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        await goesToTheirFoot(player);
        if (hasFound(player, 'foundTrap')) {
            player.teleport(TOP_OF_STAIRS.copy());
            player.sendMessage('You climb up the stairs.');
            return;
        }
        player.sendMessage('As you climb the stairs you hear a click...');
        player.playSound(CLICK);
        // "Screen fades in and out." (RuneScape's transcript); Lost City has a note that it goes dark, and not how: by the game's own fade
        void darken(player);
        await pDelay(2);
        if (!activeWorld.playerOnline(player)) {
            return;
        }
        player.sendMessage('You have fallen through a trap!');
        player.teleport(BELOW_TRAP.copy());
        void lighten(player);
        await pDelay(2);
        if (activeWorld.playerOnline(player) && !isDying(player)) {
            dealDamage(player, { damage: fallDamage(player, 0.2), unowned: true, atOnce: true });
        }
    });

export const investigatesStairs = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await onObstacle(player, () => goesToTheirFoot(player));
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    if (player.skills.getLevel('thieving') < THIEVING_NEEDED) {
        player.sendMessage("You don't find anything interesting");
        return;
    }
    finds(player, 'foundTrap');
    const trained = `Your trained senses as a thief enable you\nto see that there is a trap in these stairs.\nYou make a note of its location for\nfuture reference when using these stairs.`;
    await dialogue([player], [text => trained]);
};

const LID = {
    opens: { animation: 536, sound: 'rs:sound/chest_open', says: 'You open the chest.' },
    shuts: { animation: 535, sound: 'rs:sound/chest_close', says: 'You close the chest.' },
} as const;
const STANDS_OPEN_FOR = standsFor(300);

const turnsLid = async ({ player, object }: ObjectInteractionAction, way: keyof typeof LID): Promise<void> => {
    const { animation, sound, says } = LID[way];
    player.playAnimation(animation);
    player.playSound(sound);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    void showStage(player.instance, object, way === 'opens' ? CHEST.open : CHEST.shut, STANDS_OPEN_FOR);
    player.sendMessage(says);
};
export const opensChest = (action: ObjectInteractionAction): Promise<void> => turnsLid(action, 'opens');
export const shutsChest = (action: ObjectInteractionAction): Promise<void> => turnsLid(action, 'shuts');

/** The totem, for whoever has none; and it shuts by itself. */
export const searchesChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (hasTotem(player)) {
        player.sendMessage('The chest is empty.');
    } else if (await dialogue([player], [text => `Inside the chest you find the tribal totem.`])) {
        giveOrDrop(player, { itemId: gameId(TOTEM), amount: 1 });
    } else {
        return;
    }
    void showStage(player.instance, object, CHEST.shut, STANDS_OPEN_FOR);
};
