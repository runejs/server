import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { activeMods, findItem, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import { type NpcSpawn, loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { type ShopConfiguration, completed } from '@engine/config/shop-config';
import { modSources } from '@engine/mods/content';
import { questMap } from '@engine/plugins/loader';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { loadServerConfiguration } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from '../dead-clicks/answers';
import { npcOptions } from '../dead-clicks/dead';
import { walk } from '../npc-combat-import';
import { type Fault, type ShopFile, faultsIn } from './faults';
import { type Opened, isTrade, shopsOpenedBy } from './trade';

/** A spawned NPC's option to trade, and what it opens. */
export interface Counter extends Opened {
    npc: string;
    id: number;
    name: string;
    option: string;
    /** Opens for a player who has done every quest, and not for a new one. */
    afterQuests: boolean;
}

export interface Shops {
    shops: Map<string, ShopFile>;
    counters: Counter[];
    /** The shops some plugin names itself, or a keeper opens in talk: by talk, by an object, or by an NPC this checkout does not spawn. */
    named: Map<string, string[]>;
    spawns: readonly NpcSpawn[];
}

const KEEPERS = dataPath('config', 'shopkeepers.json');
const OPENS_NOTHING = 'opens no shop';
const OPENS_SEVERAL = 'opens several shops';
const NOBODY_OPENS = 'nobody opens it';

const shopFiles = (): Map<string, ShopFile> => {
    const folders = [dataPath('config', 'shops'), ...modSources(activeMods, 'shops').map(({ dir }) => dir)];
    const written: Record<string, ShopConfiguration> = Object.assign(
        {},
        ...folders.flatMap(folder => walk(folder, '.json')).map(file => JSON.parse(readFileSync(file, 'utf8'))),
    );
    return new Map(Object.keys(written).map(key => [key, completed(key, written) as ShopFile]));
};

/** Where the plugins name each shop, by its key in quotes. The keepers' list is not among them: its NPCs are asked. */
const namedIn = (keys: Iterable<string>): Map<string, string[]> => {
    const mods = readdirSync('mods', { withFileTypes: true }).filter(entry => entry.isDirectory());
    const files = [join('src', 'plugins'), ...mods.map(({ name }) => join('mods', name))]
        .flatMap(folder => walk(folder, '.ts'))
        .filter(file => !file.endsWith('.test.ts'))
        .map(file => ({ file, text: readFileSync(file, 'utf8') }));
    return new Map([...keys].map(key => [key, files.filter(({ text }) => text.includes(`'${key}'`)).map(({ file }) => file)]));
};

/** The shops whose keepers open them in talk alone, by the keepers' list, for the keepers that are about (`shown`). */
export const openedInTalk = (byTalk: Record<string, string>, shown: ReadonlySet<string>): string[] =>
    Object.entries(byTalk).flatMap(([keeper, shop]) => (shown.has(keeper) ? [shop] : []));

/** Loads the server's whole config and every plugin, and asks each spawned NPC that offers to trade what it opens. */
export const readShops = async (otherSpawns: string[] = []): Promise<Shops> => {
    logger.pinoLogger.level = 'silent';
    // The loader only logs a plugin it cannot load, and its shops would look as if nobody opened them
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
    const spawns = [...npcSpawns];
    for (const folder of otherSpawns) {
        spawns.push(...(await loadNpcSpawnConfigurations(folder)));
    }
    // Some plugins read the world as they load, so there is one: empty, and it never ticks
    npcSpawns.length = 0;
    await activateGameWorld(new ManualTickDriver());
    if (failures.length) {
        throw new Error(failures.join('\n'));
    }
    keepOutOfTheCatalogue();

    const shops = shopFiles();
    const counters: Counter[] = [];
    const talkers = new Set<string>();
    for (const key of new Set(spawns.map(({ npcKey }) => npcKey))) {
        const options = npcOptions(key);
        for (const { shown } of options.filter(({ option }) => /^talk.to$/i.test(option))) {
            talkers.add(shown.key ?? key);
        }
        for (const { option, name, npc, shown } of options.filter(each => isTrade(each.option))) {
            const fresh = await shopsOpenedBy(npc, shown, option);
            const done = fresh.shops.length
                ? fresh
                : await shopsOpenedBy(
                      npc,
                      shown,
                      option,
                      Object.values(questMap).map(({ id }) => id),
                  );
            counters.push({ npc: key, id: shown.gameId, name, option, ...done, afterQuests: done !== fresh && done.shops.length > 0 });
        }
    }
    const named = namedIn(shops.keys());
    const { byTalk = {} } = JSON.parse(readFileSync(KEEPERS, 'utf8')) as { byTalk?: Record<string, string> };
    openedInTalk(byTalk, talkers).forEach(shop => named.get(shop)?.push(KEEPERS));
    return { shops, counters, named, spawns };
};

/** The shops no spawned NPC opens, by an option or in talk, and no plugin names. */
export const unopened = ({ shops, counters, named }: Shops): string[] => {
    const opened = new Set(counters.flatMap(counter => counter.shops));
    return [...shops.keys()].filter(key => !opened.has(key) && !named.get(key)?.length);
};

/** Everything wrong with the shops and with those who keep them. */
export const faultsOf = (all: Shops): Fault[] => [
    ...all.counters.flatMap(({ npc, option, shops }) =>
        shops.length === 1 ? [] : [{ key: npc, fault: `${option} ${shops.length ? OPENS_SEVERAL : OPENS_NOTHING}` }],
    ),
    ...unopened(all).map(key => ({ key, fault: NOBODY_OPENS })),
    ...[...all.shops].flatMap(([key, shop]) => faultsIn(shop, item => findItem(item) !== null).map(fault => ({ key, fault }))),
];
