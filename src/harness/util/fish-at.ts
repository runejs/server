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
 * there, or uses an item on it (`use <item id>`). A spot that moves off as they step up to it is let go, and the next one taken. (Routing from further off to a spot only a corner away is the engine's to fix; this scene tests fishing.)
 */
export const fishAtNearest = async (fisher: Fisher, npcId: number, option: string, tries = 4): Promise<void> => {
    const { self, player, time, put } = fisher;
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
    const again = (await player.look(4)).entities.find(
        entity => entity.type === 'npc' && entity.id === npcId && entity.at.x === spot.at.x && entity.at.y === spot.at.y,
    );
    if (!again) {
        if (tries <= 1) {
            throw new Error(`every fishing spot ${npcId} moved off as the player came`);
        }
        return fishAtNearest(fisher, npcId, option, tries - 1);
    }
    if (option.startsWith('use ')) {
        // Use, then the spot's Use row
        const slot = self().inventory.findIndex(Number(option.slice('use '.length)));
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${slot}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(again.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(again.ref, row.option);
        return;
    }
    await clickInView(player, time, again.ref, option);
};
