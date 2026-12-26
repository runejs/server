import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { findNpc } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { monstersOf, watchDungeons } from './dungeon';
import type { Home } from './home';
import { type OwnedRoom, planeOf } from './owned-house';
import { type Spot, rooms } from './rooms';

/**
 * The monsters of a house's dungeon: things in their places until challenge mode is on, and then themselves, who go for whoever comes near, the owner too
 * ("Attacks any players during Challenge or PvP mode": Jagex's manual, article 2573, 28 August 2006). One that is killed is back, a guard sooner than the
 * treasure room's (OSRS, rsprox 2872, 2877, 2904); how long, each has in its config.
 *
 * UNVERIFIED (MF-162): how far they stray. They do walk about (rsprox 2877 ticks 196 to 206), but that recording has no tiles in it for a room that is turned.
 * One in a room that is not would settle it.
 */
const STRAY = 3;

interface Post {
    home: Home;
    room: OwnedRoom;
    spot: Spot;
}
const posts = new Map<Npc, Post>();

const isUp = ({ home, room, spot }: Post): boolean =>
    [...posts.values()].some(post => post.home === home && post.room === room && post.spot === spot);

const post = async (where: Post): Promise<void> => {
    const { home, room, spot } = where;
    const monster = monstersOf(home).find(one => one.room === room && one.spot === spot)?.piece;
    // Rocnar stands on the last of the many places of an oubliette's floor; the others have one
    const place = home.hotspotsIn(room).find(({ objectId }) => objectId === spot.hotspots.at(-1));
    if (!home.manned || !monster?.npc || !place || isUp(where)) {
        return;
    }
    const npc = await activeWorld.spawnNpc(monster.npc, new Position(place.x, place.y, planeOf(room)), 'SOUTH', STRAY, home.instance, {
        respawn: false,
    });
    if (home.manned) {
        posts.set(npc, where);
    } else {
        npc.despawn();
    }
};

watchDungeons({
    wakes: home => monstersOf(home).forEach(({ room, spot }) => void post({ home, room, spot })),
    rests: home => {
        for (const [npc, { home: theirs }] of posts) {
            if (theirs === home) {
                posts.delete(npc);
                npc.despawn();
            }
        }
    },
});

/** Whether the monster of a treasure room is still alive there. */
export const isGuarded = (home: Home, room: OwnedRoom): boolean => [...posts.values()].some(one => one.home === home && one.room === room);

const killed: npcDeathActionHandler = ({ npc }) => {
    const where = posts.get(npc);
    if (!where) {
        return;
    }
    posts.delete(npc);
    void schedule(findNpc(npc.id).respawnTime!).then(() => post(where));
};

const everyone = [...rooms.values()].flatMap(({ spots }) => spots.flatMap(({ pieces }) => pieces.flatMap(({ npc }) => npc ?? [])));

export default {
    pluginId: 'rs:house_guards',
    hooks: [{ type: 'npc_death', npcs: [...new Set(everyone)], handler: killed }],
} satisfies ContentPlugin;
