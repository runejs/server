import { readFileSync, writeFileSync } from 'fs';
import { questMap } from '@engine/plugins/loader';
import { type Waiting, writtenWaiting } from '../dead-clicks/waiting';
import { SHUT_DOORS, type ShutDoors, WAITING_WAYS, deadWithoutReason, doorsIn, inWords, shutWithoutReason, waysWaiting } from './dead';
import { everywhereFrom } from './journey';
import { KNOWN_UNREACHED, type Known, count, extended, newOnes, questsBuilt, trimmed, written } from './known';
import { landingsGone, readLandings } from './landings';
import { NO_WAY_OUT, type ShutIn, reasonsGone, trapsOf, trapsWithoutReason } from './out';
import { outOfReach, standingIn } from './standing';
import { LEAST_TILES, loadWorld, runWithSaves } from './world';

/**
 * `npm run ways:check [-- --trim | --add "<reason>" | --doors]`, after `npm run build`: whether players can get to every monster that fights,
 * every shopkeeper and everybody else who answers, every rock, altar and stall that gives something and every place a clue scroll
 * sends them to, or it is among what
 * known-unreached.json has, with the reason. Prints what is new and exits 1. For the merge gate, not the unit tests: half a
 * minute and some 3 GB.
 *
 * It sets out from where players land (landings.json), walks the engine's own collision map, and really clicks whatever leads
 * on: a stand-in of level 99 with every quest the server has done and none it has not (traveller.ts). So a place is shut when
 * its door, its stairs or its ferryman takes nobody there, whatever the code says it does. It also fails when a tile of
 * landings.json is no longer in the file that is said to have it, and when a reason is a quest that has been built since.
 *
 * A door, a ladder, a gate or a cave mouth that a player can stand beside and that nothing answers needs its reason in
 * waiting-ways.json, written by a person: --add gives it none.
 *
 * A door counts as open once it has opened, or let somebody through. One that answers and stays shut needs its place in
 * shut-doors.json: among those that open to a key, a lever or a second player, which are walked through, or those that open to
 * nobody. --doors lists them all, with what they said.
 *
 * A place that a way leads into, or that the content sets a player down in, and from which nothing they can click leads back to Lumbridge,
 * needs its reason in no-way-out.json, by one of its tiles (out.ts).
 *
 * What it cannot see: a way in that takes more than one click, or a choice on a screen, or an item used on something (those are in landings.json, by hand); an
 * answer deep in a long conversation (traveller.ts tries twenty); and whether players can come by the level or fee asked for.
 *
 * --trim takes out what players get to by now, and the reasons of the ways that work. It adds nothing, and writes the file only when something goes.
 * --add puts the new ones in for the reason given, for a place whose way in comes later: say so in the merge. Then it exits 0.
 */
const check = async (saves: string): Promise<number> => {
    const known: Known = JSON.parse(readFileSync(KNOWN_UNREACHED, 'utf8'));
    const adds = process.argv.indexOf('--add');
    const reason = adds > 0 ? process.argv[adds + 1] : undefined;
    if (adds > 0 && !reason) {
        throw new Error('--add asks for the reason: quest: <name>, or a few words.');
    }
    const landings = readLandings();
    const shutDoors: ShutDoors = JSON.parse(readFileSync(SHUT_DOORS, 'utf8'));
    const moved = landingsGone(landings);
    const { world, driver } = await loadWorld(saves);
    // A click that fails says so in the world's own errors; here it is only a way that leads nowhere
    process.on('unhandledRejection', () => undefined);
    const journey = await everywhereFrom(world, driver, Object.values(landings), doorsIn(shutDoors.opens));
    const { reach, placed, dead, shut } = journey;
    if (reach.size < LEAST_TILES) {
        throw new Error(`Only ${reach.size} tiles were reached: the map did not load, or the walk set out from nowhere.`);
    }
    const unreached = outOfReach(standingIn(world, placed), placed, reach);

    const nameOfDoor = ({ placed: { object }, name, said }: (typeof shut)[number]): string =>
        `${name} ${object.objectId}: ${said ?? '(a box, or nothing)'}`;
    if (process.argv.includes('--doors')) {
        const lines = inWords(shut, nameOfDoor);
        console.log(`Doors that answer and stay shut: ${lines.length}\n${lines.map(line => `  ${line}`).join('\n')}`);
    }
    const unnamed = inWords(shutWithoutReason(shut, shutDoors), nameOfDoor);
    if (unnamed.length) {
        console.log(`Doors that answer, stay shut and are not in ${SHUT_DOORS}:\n${unnamed.map(line => `  ${line}`).join('\n')}`);
    }
    let waiting: Waiting = JSON.parse(readFileSync(WAITING_WAYS, 'utf8'));
    let list = known;
    if (process.argv.includes('--trim')) {
        list = trimmed(known, unreached);
        console.log(`Ways: ${count(known) - count(list)} within reach since the list was written, ${count(list)} left.`);
        const left = waysWaiting(waiting, dead);
        if (JSON.stringify(left) !== JSON.stringify(waiting)) {
            writeFileSync(WAITING_WAYS, writtenWaiting(left));
        }
        waiting = left;
    }
    const added = newOnes(unreached, known);
    if (reason) {
        list = extended(list, added, reason);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_UNREACHED, written(list));
    }
    const built = questsBuilt(
        list,
        Object.values(questMap).map(({ name }) => name),
    );
    if (moved.length) {
        console.log(`Landings that have moved, in landings.json:\n${moved.map(line => `  ${line}`).join('\n')}`);
    }
    if (built.length) {
        console.log(`Out of reach for a quest that is built:\n${built.map(line => `  ${line}`).join('\n')}`);
    }
    const unexplained = deadWithoutReason(dead, waiting);
    if (unexplained.length) {
        const lines = unexplained.map(line => `  ${line}`);
        console.log(`Ways a player stands before, that do nothing and have no reason in ${WAITING_WAYS}:\n${lines.join('\n')}`);
    }
    const noWayOut: ShutIn = JSON.parse(readFileSync(NO_WAY_OUT, 'utf8'));
    const traps = await trapsOf(world, driver, journey, Object.values(landings));
    const shutIn = trapsWithoutReason(traps, noWayOut);
    if (shutIn.length) {
        const lines = shutIn.map(
            ({ at, tiles, inBy }) => `  ${at.x}, ${at.y}, ${at.level} (${tiles} tiles), by ${inBy.slice(0, 3).join('; ')}`,
        );
        console.log(`Places a player gets into and never out of, with no reason in ${NO_WAY_OUT}:\n${lines.join('\n')}`);
    }
    const open = reasonsGone(traps, noWayOut);
    if (open.length) {
        console.log(`Places in ${NO_WAY_OUT} that have a way out, or that nobody gets into:\n${open.map(line => `  ${line}`).join('\n')}`);
    }
    if (!added.length) {
        console.log('Ways: nothing new is out of reach.');
    } else {
        const lines = added.map(({ key, name, at }) => `  ${key} (${name}) at ${at.x}, ${at.y}, ${at.level}`);
        console.log(`Ways: ${added.length} new, which no player can get to:\n${lines.join('\n')}`);
    }
    return moved.length || built.length || unexplained.length || unnamed.length || shutIn.length || (added.length && !reason) ? 1 : 0;
};

runWithSaves(check);
