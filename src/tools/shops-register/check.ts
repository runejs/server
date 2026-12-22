import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { type KnownFaults, listOf, newFaults, written } from './faults';
import { faultsOf, readShops } from './shops';

/**
 * `npm run shops:check [-- --trim | --add] [--spawns <npc-spawns folder>]`, after `npm run build`: whether every spawned NPC that
 * offers to trade opens one shop, every shop is opened by someone, and its stock is of items there are, that come back when
 * sold out, and has a source; or is among what known-shops.json has. Prints what is new and exits 1.
 *
 * --trim takes out what is right by now. --add puts the new ones in, for a shop that comes later: say so in the merge.
 * Then it exits 0.
 * --spawns looks at another checkout's spawns as well, so that the list can have a branch's before its merge.
 */
const KNOWN = join('src', 'tools', 'shops-register', 'known-shops.json');

const main = async (): Promise<number> => {
    const known: KnownFaults = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : {};
    const at = process.argv.indexOf('--spawns');
    const faults = faultsOf(await readShops(at > 0 ? [resolve(process.argv[at + 1])] : []));
    const added = newFaults(faults, known);
    const adds = process.argv.includes('--add');
    const trims = process.argv.includes('--trim');
    const list = listOf(known, trims ? faults : null, adds ? added : []);
    if (trims) {
        const count = (all: KnownFaults): number => Object.values(all).flat().length;
        console.log(`Shops: ${count(known) - count(listOf(known, faults))} put right since the list was written.`);
    }
    if ((adds || trims) && written(list) !== written(known)) {
        writeFileSync(KNOWN, written(list));
    }
    if (!added.length) {
        console.log('Shops: nothing new is wrong.');
        return 0;
    }
    console.log(`Shops: ${added.length} new:\n${added.map(({ key, fault }) => `  ${key}: ${fault}`).join('\n')}`);
    return adds ? 0 : 1;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
