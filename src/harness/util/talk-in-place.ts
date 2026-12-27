import { findNpc } from '@engine/config/config-handler';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { standBeside } from './stand-beside';
import type { Walker } from './walker/walker';

/** Speaking to somebody where the server has put them, in a world with everybody in it. */
export const talkInPlace = (scene: Scene, time: Lockstep, walker: Walker) => {
    /** The player beside the first of that key, and the id by which the client has them. */
    const goTo = async (key: string): Promise<number> => {
        const npc = scene.world.npcList.find(each => each?.exists && each.key === key);
        if (!npc) {
            throw new Error(`Nobody has put ${key} in the world`);
        }
        await standBeside(scene, time, npc);
        walker.chat.splice(0);
        return findNpc(key).gameId;
    };
    return {
        goTo,
        talk: async (key: string, choices: string[] = []): Promise<string[]> => walker.talk(await goTo(key), choices),
        /** What the chatbox says of somebody who will not talk. */
        refusal: async (key: string): Promise<string[]> => {
            await walker.useNpc(await goTo(key), 'Talk-to');
            return walker.chat.splice(0);
        },
    };
};
