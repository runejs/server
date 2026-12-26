import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { itemSpawns, npcSpawns } from '@engine/config/config-handler';
import { childrenOf } from '@engine/interface/children';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from './answers';
import { type Child, deadButtons } from './buttons';
import { groundItemOptions, itemOptions, npcOptions, objectOptions } from './dead';
import { type Dead, KNOWN_DEAD, type Kind, type KnownDead, extended, notKnown, trimmed, written } from './known';
import { MADE_BY, itemSources } from './report';
import {
    type DeadOption,
    WAITING_ITEMS,
    WAITING_NPCS,
    WAITING_TALK,
    type Waiting,
    isTalk,
    stillWaiting,
    withoutReason,
    writtenWaiting,
} from './waiting';

/**
 * `npm run clicks:check [-- --trim | --add]`, after `npm run build`: whether every option on the map's objects, the spawned
 * NPCs and the items, in the pack and on the ground, is answered by some hook, or is one known-dead.json has. Prints the ones
 * that are new and exits 1.
 * For the merge gate, not the unit tests: it loads the whole config, every plugin and the whole map, about 1.3 GB.
 *
 * The buttons of interfaces are looked at too (buttons.ts): none may be there that nothing answers, and no list excuses one.
 *
 * --trim takes out of the list what is answered by now, after a merge that fixed some. It can add nothing, keeps an NPC
 * the list has that this checkout does not spawn (a branch's, before its merge) while nothing answers it, and writes the
 * file only when something goes.
 *
 * An option on an item players can come by (a shop, a drop, the ground, a plugin that names it, a skill that makes it) must work or have its reason in
 * waiting-items.json as well, and so must every option of an NPC that stands in the world, in waiting-npcs.json, or for Talk-to in
 * waiting-talk.json. --trim shortens those three and nothing adds to them: the reason is for a person to write.
 *
 * --add puts the new ones in, for an NPC or item whose content comes later: say so in the merge. Then it exits 0.
 */

/** The data's files under a folder, by their ending. */
const files = (folder: string, ending: string): string[] =>
    readdirSync(folder, { recursive: true, encoding: 'utf-8' })
        .filter(file => file.endsWith(ending) && !file.endsWith('.test.ts'))
        .map(file => join(folder, file));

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
    for (const { key: id, name, option, answer } of [...itemOptions(), ...groundItemOptions()]) {
        if (answer === 'never') {
            dead.push({ kind: 'items', id, name, option });
        }
    }
    return dead;
};

let spawned: string[] = [];

/** The reasons in one of the lists, without what works by now when trimming. */
const reasonsOf = (file: string, dead: DeadOption[]): Waiting => {
    const waiting: Waiting = JSON.parse(readFileSync(file, 'utf8'));
    if (!process.argv.includes('--trim')) {
        return waiting;
    }
    const now = new Set(dead.map(({ key, option }) => `${key} ${option}`));
    const left = stillWaiting(waiting, entry => now.has(entry));
    if (JSON.stringify(left) !== JSON.stringify(waiting)) {
        writeFileSync(file, writtenWaiting(left));
    }
    return left;
};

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
    const deadOf = (kind: Kind): DeadOption[] =>
        dead.filter(each => each.kind === kind).map(({ id, option }) => ({ key: String(id), option }));
    const deadItems = deadOf('items');
    const deadNpcs = deadOf('npcs');
    const waitingItems = reasonsOf(WAITING_ITEMS, deadItems);
    const waitingNpcs = reasonsOf(WAITING_NPCS, deadNpcs);
    const waitingTalk = reasonsOf(WAITING_TALK, deadNpcs);
    const sources = itemSources({
        shop: files(join('data', 'config', 'shops'), '.json'),
        drop: files(join('data', 'config', 'npcs'), '.json'),
        ground: files(join('data', 'config', 'item-spawns'), '.json'),
        content: files(join('src', 'plugins'), '.ts'),
        made: MADE_BY.map(skill => join('data', 'config', `${skill}.json`)),
    });
    const standing = new Set(spawned);
    const itemsLeft = withoutReason(
        deadItems.filter(({ key }) => sources(key).length),
        waitingItems,
    );
    const npcsLeft = withoutReason(
        deadNpcs.filter(({ key, option }) => standing.has(key) && !isTalk(option)),
        waitingNpcs,
    );
    const talkLeft = withoutReason(
        deadNpcs.filter(({ key, option }) => standing.has(key) && isTalk(option)),
        waitingTalk,
    );
    const unexplained = [...itemsLeft, ...npcsLeft, ...talkLeft];
    if (process.argv.includes('--add')) {
        list = extended(list, dead);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_DEAD, written(list));
    }
    const tell = (what: string, left: string[]): void => {
        if (left.length) {
            console.log(`${what}:\n${left.map(line => `  ${line}`).join('\n')}`);
        }
    };
    tell(`Items players can come by, with an option that does nothing and no reason in ${WAITING_ITEMS}`, itemsLeft);
    tell(`NPCs in the world, with an option that does nothing and no reason in ${WAITING_NPCS}`, npcsLeft);
    tell(`NPCs in the world who say nothing to Talk-to, with no reason in ${WAITING_TALK}`, talkLeft);
    const buttons = deadButtons(widgetId => childrenOf<Child>(filestore.widgetStore.decodeWidget(widgetId) as unknown as Child));
    tell('Buttons a player clicks for nothing, or that are answered and never sent', buttons);
    if (!added.length) {
        console.log('Dead clicks: no new ones.');
        return unexplained.length || buttons.length ? 1 : 0;
    }
    console.log(`Dead clicks: ${added.length} new, which nothing answers:\n${added.map(line => `  ${line}`).join('\n')}`);
    return process.argv.includes('--add') && !unexplained.length && !buttons.length ? 0 : 1;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
