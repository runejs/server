import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { findNpc, npcMap } from '@engine/config/config-handler';
import { seedRandom } from '@engine/util/rng';
import { type KnownDropless, stillDropless, unexplained, writtenDropless } from '../hollow-monsters/dropless';
import { loadWorld, runWithSaves } from '../ways/world';
import { whoStandsIdle } from './fights';

/**
 * `npm run idle:check [-- --trim] [--only <key,...>]`, after `npm run build`: whether every monster that fights does something when it is set on a player. Each is,
 * from three tiles off, once in the open and, when it can shoot, cast or breathe, once with railings about the player. One that stands there
 * for more than three of its own turns, and neither attacks nor moves nor lets go, needs its reason in known-idle.json, written by a
 * person. Prints the others and exits 1. For the merge gate, not the unit tests: under a minute.
 *
 * So the metal dragons would have been found: from September to December 2026 they stood frozen before whoever had something between them and
 * the last step, and no scene had looked.
 *
 * What it cannot see: a player who walks, two monsters in each other's way, and what one does that is struck first (wt/combat-tools' idle.cjs asks that).
 *
 * --trim takes out who does something by now. It adds nothing, and writes the file only when something goes.
 */
const KNOWN_IDLE = join('src', 'tools', 'idle-monsters', 'known-idle.json');
/** Fewer than these, and the monsters did not load. */
const LEAST_KINDS = 1_000;

const check = async (saves: string): Promise<number> => {
    const known: KnownDropless = JSON.parse(readFileSync(KNOWN_IDLE, 'utf8'));
    const { world, driver } = await loadWorld(saves);
    seedRandom(1);
    const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : undefined;
    const keys = only ?? Object.keys(npcMap).filter(key => findNpc(key)?.combat);
    if (!only && keys.length < LEAST_KINDS) {
        throw new Error(`Only ${keys.length} kinds fight: the monsters did not load.`);
    }
    const idle = await whoStandsIdle(world, driver, keys);
    const standing = new Set(idle.map(({ key }) => key));
    if (process.argv.includes('--trim') && !only) {
        const left = stillDropless(known, key => standing.has(key));
        console.log(`Idle monsters: ${Object.values(left).flat().length} left with a reason.`);
        if (writtenDropless(left) !== writtenDropless(known)) {
            writeFileSync(KNOWN_IDLE, writtenDropless(left));
        }
    }
    const silent = new Set(unexplained(standing, known));
    if (!silent.size) {
        console.log(`Idle monsters: no new ones among ${keys.length}.`);
        return 0;
    }
    const lines = idle
        .filter(({ key }) => silent.has(key))
        .map(({ key, ground, ticks }) => {
            const where = ground === 'open' ? 'in the open' : 'with railings between, though it reaches further';
            return `  ${key} (${findNpc(key)?.name}): ${ticks} ticks ${where}`;
        });
    console.log(
        `Stand there and do nothing to a player they are set on, and nobody says why: ${silent.size}. Mend each, or give it its reason (${KNOWN_IDLE}):\n${lines.join('\n')}`,
    );
    return 1;
};

runWithSaves(check);
