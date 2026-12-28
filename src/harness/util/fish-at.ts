import type { Player } from '@engine/world/actor/player/player';
import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

export interface Fisher {
    self: () => Player;
    player: PlayerChannel;
    time: Lockstep;
    /** Moves the player to a tile, and waits until the client has them there. */
    put: (x: number, y: number) => Promise<void>;
}

/**
 * Puts the player on a shore tile beside the nearest fishing spot of `npcId`, square on, and clicks its option
 * there, or uses an item on it (`use <item id>`). (Routing from further off to a spot only a corner away is the engine's to fix; this scene tests fishing.)
 * Spots move on by themselves, and one that has gone before the click is looked for again.
 */
export const fishAtNearest = async (fisher: Fisher, npcId: number, option: string): Promise<void> => {
    for (let tries = 0; tries < 5; tries++) {
        if (await clicksNearest(fisher, npcId, option)) {
            return;
        }
    }
    throw new Error(`The fishing spots ${npcId} moved on five times before a click`);
};

/** False where the spot has moved on in the meantime. */
const clicksNearest = async ({ self, player, time, put }: Fisher, npcId: number, option: string): Promise<boolean> => {
    const here = self().position;
    const spot = (await player.look(12)).entities
        .filter(entity => entity.type === 'npc' && entity.id === npcId)
        .sort((a, b) => Math.hypot(a.at.x - here.x, a.at.y - here.y) - Math.hypot(b.at.x - here.x, b.at.y - here.y))[0];
    if (!spot) {
        throw new Error(`no fishing spot ${npcId} in view from ${here.x},${here.y}`);
    }
    const map = await player.map(8);
    const open = (x: number, y: number) => {
        const row = map.lines.find(line => line.trim().startsWith(`${y} `));
        const column = x - (map.self.x - map.radius);
        return row !== undefined && ['.', '@'].includes(row.trimStart().slice(`${y} `.length)[column]);
    };
    const beside = [
        [spot.at.x + 1, spot.at.y],
        [spot.at.x - 1, spot.at.y],
        [spot.at.x, spot.at.y + 1],
        [spot.at.x, spot.at.y - 1],
    ].find(([x, y]) => open(x, y));
    if (!beside) {
        throw new Error(`no shore beside the spot at ${spot.at.x},${spot.at.y}`);
    }
    await put(beside[0], beside[1]);
    const there = async () =>
        (await player.look(4)).entities.find(
            entity => entity.type === 'npc' && entity.id === npcId && entity.at.x === spot.at.x && entity.at.y === spot.at.y,
        );
    const again = await there();
    if (!again) {
        return false;
    }
    if (option.startsWith('use ')) {
        // Use, then the spot's Use row
        const slot = self().inventory.findIndex(Number(option.slice('use '.length)));
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${slot}`, 'Use');
        await time.advance(1);
        if (!(await there())) {
            return false;
        }
        const row = (await player.menuFor(again.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(again.ref, row.option);
        return true;
    }
    try {
        await clickInView(player, time, again.ref, option);
    } catch (error) {
        if (await there()) {
            throw error;
        }
        return false;
    }
    return true;
};
