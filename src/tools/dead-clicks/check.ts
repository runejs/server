import { readFileSync, writeFileSync } from 'fs';
import { itemSpawns, npcSpawns } from '@engine/config/config-handler';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from './answers';
import { itemOptions, npcOptions, objectOptions } from './dead';
import { type Dead, KNOWN_DEAD, type KnownDead, extended, notKnown, trimmed, written } from './known';

/**
 * `npm run clicks:check [-- --trim | --add]`, after `npm run build`: whether every option on the map's objects, the spawned
 * NPCs and the items is answered by some hook, or is one known-dead.json has. Prints the ones that are new and exits 1.
 * For the merge gate, not the unit tests: it loads the whole config, every plugin and the whole map, about 1.3 GB.
 *
 * --trim takes out of the list what is answered by now, after a merge that fixed some. It can add nothing, keeps an NPC
 * the list has that this checkout does not spawn (a branch's, before its merge) while nothing answers it, and writes the
 * file only when something goes.
 *
 * --add puts the new ones in, for an NPC or item whose content comes later: say so in the merge. Then it exits 0.
 */

/** The whole world of map squares, far past the 435's last one, and how many objects it has: fewer, and the map did not load. */
const SQUARES = { x: 128, y: 256 };
const PLACED = 1_500_000;

const deadOnes = (known: KnownDead): Dead[] => {
    const dead: Dead[] = [];
    let placed = 0;
    const optionsOf = objectOptions();
    for (let x = 0; x < SQUARES.x; x++) {
        for (let y = 0; y < SQUARES.y; y++) {
            const map = filestore.regionStore.getMapFile(x, y);
            for (const object of (map && filestore.regionStore.getLandscapeFile(x, y)?.landscapeObjects) || []) {
                placed++;
                const bridged = (map!.tileSettings[1][object.x & 63][object.y & 63] & 0x2) === 2;
                for (const { option, name, answer } of optionsOf(object, {
                    x: object.x,
                    y: object.y,
                    level: object.level - (bridged ? 1 : 0),
                })) {
                    if (answer === 'never') {
                        dead.push({ kind: 'objects', id: object.objectId, name, option });
                    }
                }
            }
        }
    }
    if (placed < PLACED) {
        throw new Error(`Only ${placed} objects on the map: it did not load.`);
    }
    // The list's NPCs too, spawned here or not, so that one waiting for its branch is told from one that is answered
    for (const id of new Set([...spawned, ...Object.values(known.npcs).flat().map(String)])) {
        for (const { name, option, answer } of npcOptions(id)) {
            if (answer === 'never') {
                dead.push({ kind: 'npcs', id, name, option });
            }
        }
    }
    for (const { key: id, name, option, answer } of itemOptions()) {
        if (answer === 'never') {
            dead.push({ kind: 'items', id, name, option });
        }
    }
    return dead;
};

let spawned: string[] = [];

const main = async (): Promise<number> => {
    const known: KnownDead = JSON.parse(readFileSync(KNOWN_DEAD, 'utf8'));
    logger.pinoLogger.level = 'silent';
    // The loader only logs a plugin it cannot load, and every click of that plugin's would look dead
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
    spawned = npcSpawns.map(spawn => spawn.npcKey);
    // Some plugins read the world as they load, so there is one: empty, and it never ticks
    npcSpawns.length = 0;
    itemSpawns.length = 0;
    await activateGameWorld(new ManualTickDriver());
    if (failures.length) {
        throw new Error(failures.join('\n'));
    }
    keepOutOfTheCatalogue();

    const dead = deadOnes(known);
    let list = known;
    if (process.argv.includes('--trim')) {
        const keys = new Set(dead.map(({ kind, id, option }) => `${kind}|${id}|${option}`));
        const gone = Object.values(known)
            .flatMap(kind => Object.values(kind))
            .flat().length;
        list = trimmed(known, (kind, id, option) => keys.has(`${kind}|${id}|${option}`));
        const left = Object.values(list)
            .flatMap(kind => Object.values(kind))
            .flat().length;
        console.log(`Dead clicks: ${gone - left} answered since the list was written, ${left} left.`);
    }
    const added = notKnown(dead, known);
    if (process.argv.includes('--add')) {
        list = extended(list, dead);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_DEAD, written(list));
    }
    if (!added.length) {
        console.log('Dead clicks: no new ones.');
        return 0;
    }
    console.log(`Dead clicks: ${added.length} new, which nothing answers:\n${added.map(line => `  ${line}`).join('\n')}`);
    return process.argv.includes('--add') ? 0 : 1;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
