import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/** In 2048ths of a circle for each client cycle: the strange box's, Lost City 377's (macro_event_strange_box.rs2). */
const SPEED = { least: 7, most: 15 };
const speed = (): number => (random() < 0.5 ? -1 : 1) * (SPEED.least + Math.floor(random() * (SPEED.most - SPEED.least + 1)));

/** Has what stands in a window turn about two axes at once, either way and all of it alike. */
export const tumbles = (player: Player, window: number, children: number[]): void => {
    const [x, y] = [speed(), speed()];
    children.forEach(child => player.outgoingPackets.turnWidgetModel(window, child, x, y));
};
