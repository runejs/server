import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { findItem, npcDefinition } from '@engine/config/config-handler';
import { Places } from '../dead-clicks/places';
import { reportOf } from './report';
import { faultsOf, readShops } from './shops';
import { Stocks377, differences } from './stocks-377';

/**
 * `npm run shops:register -- --source <Lost City 377's content> [--spawns <npc-spawns folder>]... [--report <file.md>]`, after
 * `npm run build`: every spawned NPC that offers to trade and opens no shop, with the shop Lost City gives it; the shops nobody
 * opens; and where a shop differs from Lost City's. What people write under the report's notes line is kept.
 */
const values = (name: string): string[] =>
    process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));

const main = async (): Promise<void> => {
    const [folder] = values('--source');
    if (!folder) {
        throw new Error("Name Lost City 377's content folder (maps/, pack/, scripts/) with --source.");
    }
    const source = new Stocks377(folder);
    const places = new Places(join(folder, 'maps'));
    const all = await readShops(values('--spawns').map(each => resolve(each)));
    const counters = all.counters.map(counter => {
        const at = all.spawns.find(({ npcKey }) => npcKey === counter.npc)!.spawnPosition;
        const tile = { x: at.x, y: at.y, level: at.level };
        return { ...counter, where: `${places.nameOf(tile)} (${at.x},${at.y})`, tier: places.tierOf(tile) };
    });
    const shops = [...all.shops].map(([key, shop]) => {
        const keepers = counters.filter(counter => counter.shops.includes(key)).map(({ id }) => id);
        const inv = source.invOf(key, keepers);
        const terms = keepers.map(id => source.ofKeeper(id)).find(each => each?.inv === inv) ?? (inv ? source.ofShop(inv) : undefined);
        const stock = inv ? source.stocks.get(inv) : undefined;
        return {
            key,
            title: shop.name,
            source: shop.___source,
            inv: stock && inv,
            differences: stock ? differences(shop, stock, terms, item => findItem(item)?.gameId) : [],
        };
    });
    const opened = new Set(counters.flatMap(counter => counter.shops));
    const here = new Set(shops.filter(({ key }) => opened.has(key) || all.named.get(key)?.length).map(({ inv }) => inv));
    const missing = [...source.stocks.keys()].flatMap(inv => {
        const terms = source.ofShop(inv);
        const keepers = source.keepersOf(inv).map(id => `${npcDefinition(id)?.name ?? '?'} (${id})`);
        return terms && !here.has(inv) ? [{ terms, keepers }] : [];
    });
    const unkept = source.unkept.filter(inv => !here.has(inv));
    const report = reportOf({ counters, shops, faults: faultsOf(all), missing, unkept, source });
    const [file] = values('--report');
    if (file) {
        let kept = '';
        try {
            kept = readFileSync(resolve(file), 'utf8').split('<!-- notes -->')[1] ?? '';
        } catch {}
        writeFileSync(resolve(file), `${report}\n<!-- notes -->${kept || '\n'}`);
    }
    console.log(report.split('\n## 1.')[0]);
    process.exit(0);
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
