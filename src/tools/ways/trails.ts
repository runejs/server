import { readFileSync } from 'fs';
import { findNpc } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import type { World } from '@engine/world/world';
import { type Scroll, type Tile, levelNames, levels, waysAreBuilt } from '@plugins/minigames/treasure-trails/scrolls';
import type { PlacedObject, Reach } from '../dead-clicks/walk';
import { SHUT_DOORS, type ShutDoors, doorsIn } from './dead';
import { everywhereFrom } from './journey';
import { readLandings } from './landings';
import { type Standing, outOfReach } from './standing';
import { VETERAN } from './traveller';
import { LEAST_TILES, loadWorld, runWithSaves } from './world';

/**
 * `npm run trails:check`, after `npm run build`: whether a player who has done no quest gets to everywhere the clue scrolls send
 * them, to search, to dig, to speak to somebody, or to kill one who has a key. ways:check walks as one who has done every quest the
 * server has; a scroll that only a quest makes possible has to name it (`quest` in data/config/treasure-trails.json), so that it
 * comes only to those who have done it. Prints those that name none and exits 1.
 *
 * `-- --level <n>` walks as somebody of that level in every skill and only lists what is beyond them: the game sends a player to a
 * place whose skill they lack all the same, as it did in 2006.
 *
 * What it cannot see is what ways:check cannot. The doors that open to a key or a lever (shut-doors.json) count as open here too,
 * but for those whose reason names a quest.
 */

const at = ({ x, y, level }: Tile): string => `${x}, ${y}, ${level}`;

/** Everybody in the world of that kind, its variations too, and an NPC that shows one of them to who has done no quest: its variable stands at nought. */
const everybody = (world: World, kinds: string[]): Standing[] => {
    const ids = kinds.map(kind => findNpc(kind).gameId);
    return world.npcList.flatMap(npc =>
        npc && (kinds.some(kind => npc.key === kind || findNpc(npc.key)?.variationOf === kind) || ids.includes(npc.childrenIds?.[0] ?? -1))
            ? [{ key: npc.key, name: npc.key, at: { x: npc.position.x, y: npc.position.y, level: npc.position.level } }]
            : [],
    );
};

/** What must be got to for a scroll, and any one of each will do. */
const asksFor = (world: World, { scroll, search, dig, talk }: Scroll): { what: string; anyOf: Standing[] }[] => {
    const name = `clue scroll ${scroll}`;
    const people = [talk && [talk.npc].flat(), search?.lock?.from].flatMap(kinds => (kinds ? [kinds] : []));
    return [
        ...(dig ? [{ what: `the spot at ${at(dig)}`, anyOf: [{ key: name, name, at: dig, near: 1 }] }] : []),
        ...(search
            ? [{ what: `object ${search.object} at ${at(search)}`, anyOf: [{ key: `object ${search.object}`, name, at: search }] }]
            : []),
        ...people.map(kinds => ({ what: kinds.join(' or '), anyOf: everybody(world, kinds) })),
    ];
};

/** What each scroll asks for that is out of reach, or is nowhere. */
const beyond = (world: World, scrolls: Scroll[], placed: PlacedObject[], reach: Reach): { scroll: Scroll; what: string }[] => {
    const asked = scrolls.flatMap(scroll => asksFor(world, scroll).map(each => ({ scroll, ...each })));
    const out = new Set(
        outOfReach(
            asked.flatMap(({ anyOf }) => anyOf),
            placed,
            reach,
        ),
    );
    return asked.filter(({ anyOf }) => anyOf.every(each => out.has(each)));
};

/** The doors that open without any quest: a quest's own say so in their reason, its name in brackets at the end. */
const withoutQuests = (opens: ShutDoors['opens']): ShutDoors['opens'] => {
    const quests = Object.values(questMap).map(({ name }) => `(${name})`);
    return Object.fromEntries(Object.entries(opens).filter(([reason]) => !quests.some(quest => reason.endsWith(quest))));
};

const check = async (saves: string): Promise<number> => {
    const asked = process.argv.indexOf('--level');
    const level = asked > 0 ? Number(process.argv[asked + 1]) : VETERAN.level;
    const { opens }: ShutDoors = JSON.parse(readFileSync(SHUT_DOORS, 'utf8'));
    const landings = Object.values(readLandings()).filter(({ quest }) => !quest);
    const { world, driver } = await loadWorld(saves);
    // A click that fails says so in the world's own errors; here it is only a way that leads nowhere
    process.on('unhandledRejection', () => undefined);
    const { reach, placed } = await everywhereFrom(world, driver, landings, doorsIn(withoutQuests(opens)), { questsDone: false, level });
    if (reach.size < LEAST_TILES) {
        throw new Error(`Only ${reach.size} tiles were reached: the map did not load, or the walk set out from nowhere.`);
    }
    const lines = levelNames.flatMap(level => {
        const scrolls = levels[level].scrolls.filter(scroll => waysAreBuilt(scroll) && scroll.quest === undefined && !scroll.takenBy);
        return beyond(world, scrolls, placed, reach).map(({ scroll, what }) => `  ${level} ${scroll.scroll}: ${what}`);
    });
    console.log(
        lines.length
            ? `Trails: ${lines.length} that nobody without a quest${level === VETERAN.level ? '' : ` and of level ${level}`} can follow, and that name none:\n${lines.join('\n')}`
            : 'Trails: nobody is sent where they cannot go.',
    );
    return lines.length && level === VETERAN.level ? 1 : 0;
};

runWithSaves(check);
