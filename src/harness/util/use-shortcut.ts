import { Position } from '@engine/world/position';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

type Tile = [number, number, number?];

/**
 * For the agility shortcut scenes: puts the player somewhere, waiting for the client to follow, and uses a shortcut
 * from there as a player would, by clicking it on screen.
 */
export const shortcutUser = (scene: Scene, player: PlayerChannel, time: Lockstep) => {
    const self = () => scene.world.findPlayer(scene.username)!;
    /** What the client saw during the last shortcut used: its own animations, the sounds, the chat lines, graphics. */
    const seen = { animations: [] as number[], sounds: [] as number[], messages: [] as string[], graphics: [] as number[] };
    const advance = time.advance.bind(time);
    time.advance = async (ticks?: number) => {
        const result = await advance(ticks);
        for (const o of result.observations as Array<{ type: string } & Record<string, unknown>>) {
            if (o.type === 'self.animation') {
                seen.animations.push(o.id as number);
            } else if (o.type === 'message.PlaySound') {
                seen.sounds.push(o.soundId as number);
            } else if (o.type === 'message.ReceiveChatboxMessage') {
                seen.messages.push(o.message as string);
            } else if (o.type === 'message.CreateStationaryGFX') {
                seen.graphics.push(o.id as number);
            }
        }
        return result;
    };
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;

    const put = async ([x, y, level = 0]: Tile) => {
        self().teleport(new Position(x, y, level));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y && seen.level === level) {
                break;
            }
        }
        await time.advance(2);
    };

    /** Clicks `option` on the object at `tile` from where the player stands. */
    const use = async (objectId: number, tile: [number, number], option: string) => {
        const object = (await player.look(15)).entities.find(
            e => e.type === 'object' && e.id === objectId && e.at.x === tile[0] && e.at.y === tile[1],
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.join(',')} in view from ${where()}`);
        }
        await clickInView(player, time, object.ref, option);
    };

    /** From `from`, uses the object at `tile` and waits for the player at `to`; the Agility XP it paid. */
    const shortcut = async (from: Tile, objectId: number, tile: [number, number], option: string, to: Tile) => {
        await put(from);
        for (const list of Object.values(seen)) {
            list.length = 0;
        }
        const before = self().skills.agility.exp;
        await use(objectId, tile, option);
        const landing = `${to[0]},${to[1]},${to[2] ?? 0}`;
        for (let tick = 0; tick < 25 && where() !== landing; tick++) {
            await time.advance(1);
        }
        expect([where(), objectId]).toEqual([landing, objectId]);
        await time.advance(6);
        return self().skills.agility.exp - before;
    };

    return { self, where, put, use, shortcut, seen };
};
