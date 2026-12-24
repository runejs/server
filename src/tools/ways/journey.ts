import { findObject } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import { npcOptions, objectOptions } from '../dead-clicks/dead';
import { loadWholeMap, objectsOn } from '../dead-clicks/map';
import type { Tile } from '../dead-clicks/places';
import { isTalk } from '../dead-clicks/waiting';
import { type PlacedObject, Reach } from '../dead-clicks/walk';
import { type Landing, toTile } from './landings';
import { isDoor, isFurniture, isPassage, isWay } from './options';
import { type Outcome, Traveller, type Way } from './traveller';

/**
 * The tiles along each of an object's four sides, from all those around it. A way is tried from every side a player gets to, since
 * two sides may be two places: a stile, a railing, a ledge.
 */
export const sidesOf = (around: Tile[]): Tile[][] => {
    const [west, east] = [Math.min(...around.map(({ x }) => x)), Math.max(...around.map(({ x }) => x))];
    const [south, north] = [Math.min(...around.map(({ y }) => y)), Math.max(...around.map(({ y }) => y))];
    const along = ({ x }: Tile): boolean => x > west && x < east;
    const beside = ({ y }: Tile): boolean => y > south && y < north;
    return [
        around.filter(tile => tile.y === south && along(tile)),
        around.filter(tile => tile.y === north && along(tile)),
        around.filter(tile => tile.x === west && beside(tile)),
        around.filter(tile => tile.x === east && beside(tile)),
        // On it: a bridge, a trapdoor
        around.filter(tile => along(tile) && beside(tile)),
    ];
};

/** Whether an object of this id has an option that leads anywhere, or one of the objects it turns into has. */
const mayLead = (objectId: number, asked: Map<number, boolean>): boolean => {
    let may = asked.get(objectId);
    if (may === undefined) {
        const config = findObject(objectId);
        const forms = [config, ...(config?.configChangeDest ?? []).map(id => (id >= 0 && id !== 65535 ? findObject(id) : null))];
        may = forms.some(form =>
            (form?.options ?? []).some(option => option && (isWay(option.toLowerCase(), form?.name ?? '') || isDoor(option.toLowerCase()))),
        );
        asked.set(objectId, may);
    }
    return may;
};

export interface Gone extends Outcome {
    way: Way;
    name: string;
}

/** A way on an object, by what the object is called. */
export interface WayOf {
    placed: PlacedObject;
    option: string;
    name: string;
}

export interface Journey {
    reach: Reach;
    placed: PlacedObject[];
    gone: Gone[];
    /** What a player can stand beside that ought to take them on, and that nothing answers. */
    dead: WayOf[];
    /** The doors that answer a player and stay shut for them, with what is said. The walk goes through them all the same. */
    shut: (WayOf & { said?: string })[];
}

const placeOf = ({ object, at }: PlacedObject): string => `${object.objectId}@${at.x},${at.y},${at.level}`;

/** The doors nobody has got through or seen open, from any side. */
const staysShut = (gone: Gone[], traveller: Traveller): Journey['shut'] => {
    const doors = new Map<string, Journey['shut'][number]>();
    const open = new Set<string>();
    for (const { way, name, ends, said } of gone) {
        if (!('placed' in way) || !isDoor(way.option) || isFurniture(name)) {
            continue;
        }
        const key = placeOf(way.placed);
        if (ends.length || traveller.hasOpened(way.placed.at)) {
            open.add(key);
        }
        doors.set(key, { placed: way.placed, option: way.option, name, said: doors.get(key)?.said ?? said });
    }
    return [...doors].filter(([key]) => !open.has(key)).map(([, door]) => door);
};

/** Everywhere a player gets to from the landings: on foot, through the doors that answer, and by every way that takes them on. */
export const everywhereFrom = async (world: World, driver: ManualTickDriver, landings: Landing[]): Promise<Journey> => {
    loadWholeMap(world);
    const optionsOf = objectOptions();
    const placed = objectsOn(world);
    const asked = new Map<number, boolean>();
    const ways: WayOf[] = [];
    const dead: WayOf[] = [];
    const doors: { placed: PlacedObject; answered: string[] }[] = [];
    for (const each of placed) {
        if (!mayLead(each.object.objectId, asked)) {
            continue;
        }
        for (const { option, answer, name } of optionsOf(each.object, each.at)) {
            if (answer === 'never') {
                if ((isWay(option, name) || isDoor(option)) && !isFurniture(name)) {
                    dead.push({ placed: each, option, name });
                }
                continue;
            }
            if (isWay(option, name)) {
                ways.push({ placed: each, option, name });
            } else if (isDoor(option)) {
                doors.push({ placed: each, answered: ['open'] });
                // Some take whoever opens them somewhere: the shed in Lumbridge's swamp, a guild's door
                ways.push({ placed: each, option, name });
            }
        }
    }
    const passages: { npc: Npc; option: string; name: string }[] = [];
    const passagesOf = new Map<string, { option: string; name: string }[]>();
    for (const npc of world.npcList.filter(npc => npc)) {
        // They stand in the world, since some ways ask for one nearby (the Shantay Pass and its guard), but take no turns: they
        // would wander off, or fight whoever comes by
        npc.tick = () => Promise.resolve();
        if (!passagesOf.has(npc.key)) {
            passagesOf.set(
                npc.key,
                npcOptions(npc.key).filter(({ option, answer }) => answer !== 'never' && (isPassage(option) || isTalk(option))),
            );
        }
        passages.push(...passagesOf.get(npc.key)!.map(({ option, name }) => ({ npc, option, name })));
    }

    const reach = new Reach(
        world,
        doors,
        landings.filter(({ from }) => !from).flatMap(({ at }) => at.map(toTile)),
    );
    const further = new Set(landings.filter(({ from }) => from));
    const traveller = new Traveller(world, driver);
    const gone: Gone[] = [];
    const tried = new Set<string>();
    for (;;) {
        const next: Omit<Gone, keyof Outcome>[] = [];
        const once = (key: string): boolean => !tried.has(key) && !!tried.add(key);
        for (const { placed: each, option, name } of ways) {
            for (const [side, tiles] of sidesOf(reach.besides(each)).entries()) {
                const from = tiles.find(tile => reach.has(tile));
                if (from && once(`${placeOf(each)} ${option} ${side}`)) {
                    next.push({ way: { from, option, placed: each }, name });
                }
            }
        }
        for (const { npc, option, name } of passages) {
            const from = near(npc.position, 1).find(tile => reach.has(tile));
            // A crowd of one kind says one thing; a captain in each port may sail elsewhere
            if (
                from &&
                once(isTalk(option) ? `${npc.key} ${npc.position.x >> 6},${npc.position.y >> 6} ${option}` : `${npc.worldIndex} ${option}`)
            ) {
                next.push({ way: { from, option, npc }, name });
            }
        }
        let landed = false;
        for (const landing of further) {
            if (landing.from!.some(corner => reach.comesWithin(toTile(corner), 2))) {
                further.delete(landing);
                landed = reach.goOnFrom(landing.at.map(toTile)) || landed;
            }
        }
        if (!next.length && !landed) {
            return { reach, placed, gone, dead: dead.filter(way => reach.reaches(way.placed)), shut: staysShut(gone, traveller) };
        }
        const outcomes = await traveller.try(next.map(({ way }) => way));
        outcomes.forEach((outcome, index) => gone.push({ ...next[index], ...outcome }));
        reach.goOnFrom(outcomes.flatMap(({ ends }) => ends));
    }
};

const near = ({ x, y, level }: Tile, by: number): Tile[] => {
    const tiles: Tile[] = [];
    for (let dx = -by; dx <= by; dx++) {
        for (let dy = -by; dy <= by; dy++) {
            tiles.push({ x: x + dx, y: y + dy, level });
        }
    }
    return tiles;
};
