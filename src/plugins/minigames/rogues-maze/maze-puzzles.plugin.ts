import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { stepThrough } from '@plugins/objects/doors/walk-through-door';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { FACES } from './maze-map';
import { Seq, catchOut } from './maze-traps';

// UNVERIFIED (MT-64), heard in no recording and on no film: rogue_gear_select, rogue_magic_door by Jagex's name for the sound alone.
/**
 * The maze's two puzzle doors (Jagex's Knowledge Base, article 1985). The knobs: "When you click it, every knob connected to that one
 * will turn in the opposite direction. To get the door open, use your wits to get all the knobs to point up." The mosaic: "A piece is
 * missing and the pieces you have are displayed. Click the correct one for the pattern and the door will open. Failing the puzzle will
 * trigger a trap and you will fail the maze." The 435's own windows are 290 and 293; the line for the right piece is on film
 * (3gz1D3Zgywc, 1 September 2006, 2:25).
 *
 * UNVERIFIED (CW-95): how the knobs stand at first (here turned about at random, from the way they should be, so that there is always a
 * way back), and what one hears who tries the wrong piece. A film of either would settle it.
 */
const MAGIC_DOOR = { seq: 2205, sound: 'rs:sound/rogue_magic_door' };

const goThrough = async (player: Player, door: LandscapeObject): Promise<void> => {
    const [dx, dy] = FACES[door.orientation & 3];
    const itsTile = new Position(door.x, door.y, door.level);
    const there = player.position.equals(itsTile) ? new Position(door.x + dx, door.y + dy, door.level) : itsTile;
    await onObstacle(player, async () => {
        player.instance.animateGameObject(door, MAGIC_DOOR.seq);
        player.playSound(MAGIC_DOOR.sound);
        await pDelay(0);
        stepThrough(player, there);
    });
};

/** The door each player has a puzzle of open, and how its knobs stand: quarters clockwise from pointing up, row by row. */
const atDoor = new WeakMap<Player, { door: LandscapeObject; knobs: number[] }>();

const KNOBS_DOOR = 'rs:object/7232';
const KNOBS = 290;
const KNOBS_GRID = { widgetId: KNOBS, containerId: 8 };
const FIRST_KNOB = 9;
const DIAL = 'rs:dial';
const ACROSS = 3;
/** Turning a quarter on from each way of pointing, up first, and a quarter back. */
const CLOCKWISE = [2222, 2224, 2226, 2228];
const ANTICLOCKWISE = [2229, 2223, 2225, 2227];

const connectedTo = (knob: number): number[] => {
    const [column, row] = [knob % ACROSS, Math.floor(knob / ACROSS)];
    return FACES.map(([dx, dy]) => [column + dx, row + dy])
        .filter(([x, y]) => x >= 0 && y >= 0 && x < ACROSS && y < ACROSS)
        .map(([x, y]) => x + y * ACROSS);
};
const quarters = (n: number): number => ((n % 4) + 4) % 4;

/** Turns a knob a quarter, and those joined to it the other way; shows it, if there is anyone to show it to. */
export const turn = (knobs: number[], knob: number, way: 1 | -1, show?: (knob: number, seq: number) => void): void => {
    for (const [turned, by] of [[knob, way], ...connectedTo(knob).map(other => [other, -way])]) {
        show?.(turned, (by > 0 ? CLOCKWISE : ANTICLOCKWISE)[knobs[turned]]);
        knobs[turned] = quarters(knobs[turned] + by);
    }
};
export const isSolved = (knobs: number[]): boolean => knobs.every(quarter => quarter === 0);

const muddled = (): number[] => {
    const knobs = Array<number>(ACROSS * ACROSS).fill(0);
    while (isSolved(knobs)) {
        for (let knob = 0; knob < knobs.length; knob++) {
            for (let times = randomBetween(0, 3); times > 0; times--) {
                turn(knobs, knob, 1);
            }
        }
    }
    return knobs;
};

const openKnobs = ({ player, object }: ObjectInteractionAction): void => {
    const knobs = muddled();
    atDoor.set(player, { door: object, knobs });
    player.interfaceState.openWidget(KNOBS, { slot: 'screen' });
    player.outgoingPackets.sendUpdateAllWidgetItemsById(
        KNOBS_GRID,
        knobs.map(() => gameId(DIAL)),
    );
    knobs.forEach((quarter, knob) => {
        // Each comes to rest where it points
        player.outgoingPackets.playWidgetAnimation(KNOBS, FIRST_KNOB + knob, CLOCKWISE[quarters(quarter - 1)]);
    });
};

const turnKnob = async ({ player, itemSlot, option }: ItemInteractionAction): Promise<void> => {
    const at = atDoor.get(player);
    if (!at) {
        return;
    }
    player.playSound('rs:sound/rogue_gear_select');
    turn(at.knobs, itemSlot, option === 'rotate-clockwise' ? 1 : -1, (knob, seq) =>
        player.outgoingPackets.playWidgetAnimation(KNOBS, FIRST_KNOB + knob, seq),
    );
    if (isSolved(at.knobs)) {
        atDoor.delete(player);
        player.interfaceState.closeAllSlots();
        await goThrough(player, at.door);
    }
};

const MOSAIC_DOOR = 'rs:object/7234';
const MOSAIC = 293;
/** The window's four pieces, each there only while the player has it. */
const PIECES: Record<number, string> = { 3: 'rs:tile:5568', 4: 'rs:tiles', 5: 'rs:tiles:5570', 6: 'rs:tiles:5571' };
const RIGHT_PIECE = 3;

const openMosaic = ({ player, object }: ObjectInteractionAction): void => {
    if (player.position.x !== object.x || player.position.y !== object.y) {
        // As with the grills, there is no way back through it
        player.playSound('rs:sound/locked');
        return;
    }
    atDoor.set(player, { door: object, knobs: [] });
    player.interfaceState.openWidget(MOSAIC, { slot: 'screen' });
};

const placePiece = async ({ player, buttonId }: ButtonAction): Promise<void> => {
    const at = atDoor.get(player);
    const piece = PIECES[buttonId];
    if (!at || !player.hasItemInInventory(piece)) {
        return;
    }
    atDoor.delete(player);
    player.removeFirstItem(piece);
    player.interfaceState.closeAllSlots();
    if (buttonId !== RIGHT_PIECE) {
        await catchOut(player, { player: Seq.SPIKED, sound: 'rs:sound/floor_spikes', line: 'You triggered a trap!' });
        return;
    }
    player.sendMessage('A perfect match!');
    await goThrough(player, at.door);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_maze_puzzles',
    hooks: [
        { type: 'object_interaction', objectIds: KNOBS_DOOR, options: 'open', walkTo: true, handler: openKnobs },
        {
            type: 'item_interaction',
            widgets: KNOBS_GRID,
            itemIds: DIAL,
            options: ['rotate-clockwise', 'rotate-anticlockwise'],
            handler: turnKnob,
        },
        { type: 'object_interaction', objectIds: MOSAIC_DOOR, options: 'open', walkTo: true, handler: openMosaic },
        { type: 'button', widgetId: MOSAIC, buttonIds: Object.keys(PIECES).map(Number), handler: placePiece },
    ],
};

export default plugin;
