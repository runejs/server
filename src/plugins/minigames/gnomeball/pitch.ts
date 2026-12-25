import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/** The Tree Gnome Stronghold's gnomeball pitch, inside its fence (Lost City 377's gnomeball_zones). */
export const PITCH: Area[] = [
    { x: 2387, y: 3481, w: 8, h: 16, level: 0 },
    { x: 2398, y: 3481, w: 9, h: 16, level: 0 },
    { x: 2384, y: 3484, w: 24, h: 9, level: 0 },
    { x: 2383, y: 3487, w: 1, h: 3, level: 0 },
];
export const isOnPitch = (position: Position): boolean => PITCH.some(area => areaContains(area, position));

export const BALL = 'rs:gnomeball';
/** Who has five goals has won, and begins again. */
export const GOALS_TO_WIN = 5;

/** A player's part in the game, saved with them: the ball they are owed is theirs even if they lose their connection. */
interface Game {
    /** The ref has told them the rules. */
    knows?: boolean;
    playing?: boolean;
    score?: number;
    /** They came with a ball of their own, or have won one: they have it as they leave. */
    owed?: boolean;
}

const KEY = 'gnomeball';

export const gameOf = (player: Player): Game => (player.savedMetadata[KEY] ??= {}) as Game;

const HAND = equipmentIndex('main_hand');

export const holdsBall = (player: Player): boolean => player.equipment.items[HAND]?.itemId === gameId(BALL);
export const hasFreeHand = (player: Player): boolean => !player.equipment.items[HAND];

/** Puts the ball in the player's hand, or takes it away. */
export const setBall = (player: Player, held: boolean): void => {
    if (held === holdsBall(player)) {
        return;
    }
    if (held) {
        player.equipment.set(HAND, { itemId: gameId(BALL), amount: 1 });
    } else {
        player.equipment.remove(HAND);
    }
    player.equipmentChanged();
};

/** Takes every ball out of the pack; whether there was one. */
export const takeBalls = (player: Player): boolean => {
    let taken = false;
    while (player.removeFirstItem(BALL) !== -1) {
        taken = true;
    }
    return taken;
};
