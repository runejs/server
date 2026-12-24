import { findNpc } from '@engine/config/config-handler';
import type { World } from '@engine/world/world';
import { levelNames, levels, waysAreBuilt } from '@plugins/minigames/treasure-trails/scrolls';
import { npcOptions, objectOptions } from '../dead-clicks/dead';
import type { Tile } from '../dead-clicks/places';
import type { PlacedObject, Reach } from '../dead-clicks/walk';

/** Something a player would come for, and where it stands. */
export interface Standing {
    /** An NPC's key, or `object <id>`. */
    key: string;
    name: string;
    at: Tile;
    /** How near a player must get to it, for a spot where nothing stands: {@link NEAR} unless given. */
    near?: number;
}

const ATTACK = 'attack';
/** What an option is called that takes something from an object, or makes something at it. */
const RESOURCE =
    /^(mine|chop[ -]?(down)?|pick|cut|steal[ -]from|take-from|smelt|spin|weave|fire|pray([ -]at)?|craft-rune|use(-quickly)?|deposit|milk|bait|lure|net|cage|harpoon|fish-in|buy)$/;
/** These grow everywhere: nobody goes anywhere for them. */
const COMMON = /^(tree|dead tree|dying tree|evergreen|cabbage|wheat)$/i;

export const isResource = (option: string, name: string): boolean => RESOURCE.test(option) && !COMMON.test(name);

/** How near a player must get: a banker is spoken to across his counter, and an NPC walks about a little. */
const NEAR = 2;

/** Where the clue scrolls send players to search and dig, but for those that wait for a quest the server has not. Whom they send them to speak to answers, and is among the NPCs. */
const trailSpots = (placed: PlacedObject[]): Standing[] =>
    levelNames
        .flatMap(level => levels[level].scrolls)
        .filter(waysAreBuilt)
        .flatMap(({ scroll, search, dig }): Standing[] => {
            const name = `clue scroll ${scroll}`;
            if (dig) {
                return [{ key: name, name, at: dig, near: 1 }];
            }
            // Where players find it: the map file has what stands on a bridge, and all of Canifis, a level up
            const there =
                search && placed.find(({ object, at }) => object.objectId === search.object && at.x === search.x && at.y === search.y);
            return search ? [{ key: `object ${search.object}`, name, at: there?.at ?? search }] : [];
        });

/**
 * Whatever is worth getting to: every NPC that does something when it is clicked, and every resource that gives something. One
 * whose every option is dead is left out (clicks:check has it), and so is an attackable one without a fight (monsters:check).
 */
export const standingIn = (world: World, placed: PlacedObject[]): Standing[] => {
    const useful = new Map<string, string | undefined>();
    const nameOf = (key: string): string | undefined => {
        if (!useful.has(key)) {
            const fights = !!findNpc(key)?.combat;
            const does = npcOptions(key).find(({ option, answer }) => answer !== 'never' && (option !== ATTACK || fights));
            useful.set(key, does?.name);
        }
        return useful.get(key);
    };
    const optionsOf = objectOptions();
    return [
        ...world.npcList.flatMap(npc => {
            const name = npc && nameOf(npc.key);
            const { x, y, level } = npc?.position ?? {};
            return name ? [{ key: npc.key, name, at: { x: x!, y: y!, level: level! } }] : [];
        }),
        ...trailSpots(placed),
        ...placed.flatMap(({ object, at }) => {
            const gives = optionsOf(object, at).find(({ option, name, answer }) => answer !== 'never' && isResource(option, name));
            return gives ? [{ key: `object ${object.objectId}`, name: gives.name, at }] : [];
        }),
    ];
};

/** Those no player gets near. */
export const outOfReach = (standing: Standing[], placed: PlacedObject[], reach: Reach): Standing[] => {
    const around = new Map(placed.map(each => [`object ${each.object.objectId}@${each.at.x},${each.at.y},${each.at.level}`, each]));
    return standing.filter(({ key, at, near = NEAR }) => {
        const object = around.get(`${key}@${at.x},${at.y},${at.level}`);
        return object ? !reach.reaches(object) : !reach.comesWithin(at, near);
    });
};
