import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { itemSpawns } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { loadServerConfiguration, serverConfig } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from '../dead-clicks/answers';
import { everywhereFrom } from './journey';
import { KNOWN_UNREACHED, type Known, count, extended, newOnes, questsBuilt, trimmed, written } from './known';
import { landingsGone, readLandings } from './landings';
import { outOfReach, standingIn } from './standing';

/**
 * `npm run ways:check [-- --trim | --add "<reason>"]`, after `npm run build`: whether players can get to every monster that fights,
 * every shopkeeper and everybody else who answers, and every rock, altar and stall that gives something, or it is among what
 * known-unreached.json has, with the reason. Prints what is new and exits 1. For the merge gate, not the unit tests: half a
 * minute and some 3 GB.
 *
 * It sets out from where players land (landings.json), walks the engine's own collision map, and really clicks whatever leads
 * on: a stand-in of level 99 with every quest the server has done and none it has not (traveller.ts). So a place is shut when
 * its door, its stairs or its ferryman takes nobody there, whatever the code says it does. It also fails when a tile of
 * landings.json is no longer in the file that is said to have it, and when a reason is a quest that has been built since.
 *
 * What it cannot see: a door that answers only that it is locked (every door something answers is walked through); a way in that
 * takes more than one click, or a choice on a screen, or an item used on something (those are in landings.json, by hand); an
 * answer deep in a long conversation (traveller.ts tries twenty); and whether players can come by the level or fee asked for.
 *
 * --trim takes out what players get to by now. It adds nothing, and writes the file only when something goes.
 * --add puts the new ones in for the reason given, for a place whose way in comes later: say so in the merge. Then it exits 0.
 */
/** Everything the walk needs to have found: fewer, and it set out from nowhere or the map did not load. */
const LEAST_TILES = 500_000;

const loadWorld = async (saves: string): Promise<{ world: Awaited<ReturnType<typeof activateGameWorld>>; driver: ManualTickDriver }> => {
    logger.pinoLogger.level = 'silent';
    // The loader only logs a plugin it cannot load, and every way of that plugin's would look shut
    const failures: string[] = [];
    const error = logger.error.bind(logger);
    logger.error = (...messages: unknown[]): void => {
        if (String(messages[0]).startsWith('Error loading plugin')) {
            failures.push(String(messages[0]));
        }
        error(...messages);
    };
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    // The stand-ins are nobody's players: they skip the tutorial, and whatever is saved of them is thrown away
    serverConfig.newPlayerStart = 'demo';
    serverConfig.playerSavePath = saves;
    itemSpawns.length = 0;
    const driver = new ManualTickDriver();
    const world = await activateGameWorld(driver);
    if (failures.length) {
        throw new Error(failures.join('\n'));
    }
    logger.pinoLogger.level = 'silent';
    keepOutOfTheCatalogue();
    return { world, driver };
};

const check = async (saves: string): Promise<number> => {
    const known: Known = JSON.parse(readFileSync(KNOWN_UNREACHED, 'utf8'));
    const adds = process.argv.indexOf('--add');
    const reason = adds > 0 ? process.argv[adds + 1] : undefined;
    if (adds > 0 && !reason) {
        throw new Error('--add asks for the reason: quest: <name>, or a few words.');
    }
    const landings = readLandings();
    const moved = landingsGone(landings);
    const { world, driver } = await loadWorld(saves);
    // A click that fails says so in the world's own errors; here it is only a way that leads nowhere
    process.on('unhandledRejection', () => undefined);
    const { reach, placed } = await everywhereFrom(world, driver, Object.values(landings));
    if (reach.size < LEAST_TILES) {
        throw new Error(`Only ${reach.size} tiles were reached: the map did not load, or the walk set out from nowhere.`);
    }
    const unreached = outOfReach(standingIn(world, placed), placed, reach);

    let list = known;
    if (process.argv.includes('--trim')) {
        list = trimmed(known, unreached);
        console.log(`Ways: ${count(known) - count(list)} within reach since the list was written, ${count(list)} left.`);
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
    if (!added.length) {
        console.log('Ways: nothing new is out of reach.');
    } else {
        const lines = added.map(({ key, name, at }) => `  ${key} (${name}) at ${at.x}, ${at.y}, ${at.level}`);
        console.log(`Ways: ${added.length} new, which no player can get to:\n${lines.join('\n')}`);
    }
    return moved.length || built.length || (added.length && !reason) ? 1 : 0;
};

const main = async (): Promise<number> => {
    const saves = mkdtempSync(join(tmpdir(), 'runejs-ways-'));
    try {
        return await check(saves);
    } finally {
        rmSync(saves, { recursive: true, force: true });
    }
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
