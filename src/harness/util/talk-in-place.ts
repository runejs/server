import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';
import { onFightStart } from '@plugins/combat/core/combat-loop';
import { IN_COMBAT_TICKS } from '@plugins/combat/core/combat-state';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { standBeside } from './stand-beside';
import type { Walker } from './walker/walker';

const CLEARED = 30;
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Speaking to somebody where the server has put them, in a world with everybody in it. */
export const talkInPlace = (scene: Scene, time: Lockstep, walker: Walker) => {
    const setUpon: Npc[] = [];
    onFightStart('talk-in-place', (attacker, target) => {
        if (isNpc(attacker) && target === walker.me && !setUpon.includes(attacker)) {
            setUpon.push(attacker);
        }
    });
    /** Whom the last one was left alone by: back where they stood as soon as the player goes on to somebody else. */
    const sentAway: Npc[] = [];
    let aloneNow = '';
    /** The player beside the first of that key, and the id by which the client has them. */
    const goTo = async (key: string): Promise<number> => {
        for (const { key: whom, position, movementRadius, instance } of key === aloneNow ? [] : sentAway.splice(0)) {
            await scene.world.spawnNpc(whom, position.copy(), 'SOUTH', movementRadius, instance);
        }
        const npc = scene.world.npcList.find(each => each?.exists && each.key === key);
        if (!npc) {
            throw new Error(`Nobody has put ${key} in the world`);
        }
        await standBeside(scene, time, npc);
        walker.chat.splice(0);
        setUpon.splice(0);
        return findNpc(key).gameId;
    };
    return {
        /** Who has begun a fight with the player since they went to the last one: a talk that ends in one is over only when the fight is. */
        setUpon,
        goTo,
        /** Beside that one with nobody else about: a blow from anyone ends a talk, and where one fights one at a time the first to strike has the player. */
        aloneWith: async (key: string): Promise<void> => {
            await goTo(key);
            const { me } = walker;
            const one = scene.world.npcList.find(each => each?.exists && each.key === key);
            const others = scene.world.npcList.filter(
                npc => npc?.exists && npc !== one && far(npc.position, me.position) < CLEARED,
            ) as Npc[];
            others.forEach(npc => npc.despawn());
            sentAway.push(...others);
            aloneNow = key;
            await time.advance(IN_COMBAT_TICKS + 2);
        },
        talk: async (key: string, choices: string[] = []): Promise<string[]> => walker.talk(await goTo(key), choices),
        /** What the chatbox says of somebody who will not talk. */
        refusal: async (key: string): Promise<string[]> => {
            await walker.useNpc(await goTo(key), 'Talk-to');
            return walker.chat.splice(0);
        },
    };
};
