import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { npcSpawns } from '@engine/config/config-handler';
import { loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { logger } from '@runejs/common';
import { loadServerConfiguration } from '@server/game/game-server';
import { type Dead, type KnownDead, extended, notKnown, trimmed, written } from '../dead-clicks/known';
import { missingOf } from './monsters';
import { attackable, monsterReader } from './spawned';

/**
 * `npm run monsters:check [-- --trim | --add] [--spawns <npc-spawns folder>]`, after `npm run build`: whether every spawned NPC that offers Attack has a
 * fight, and every value of one that fights is somebody's word, or is among what known-hollow.json has. Prints the ones that
 * are new and exits 1.
 *
 * --trim takes out what is filled in by now. It can add nothing, keeps a monster this checkout does not spawn (a branch's,
 * before its merge) while it lacks it still, and writes the file only when something goes.
 * --add puts the new ones in, for a monster whose fight comes later: say so in the merge. Then it exits 0.
 * --spawns looks at another checkout's spawns as well, so that the list can have a branch's before its merge.
 */
const KNOWN_HOLLOW = join('src', 'tools', 'hollow-monsters', 'known-hollow.json');
const NO_FIGHT = 'fight';

const hollowIn = (keys: Iterable<string>): Dead[] => {
    const read = monsterReader();
    return [...keys].flatMap(key => {
        const monster = read(key);
        const lacks = !monster ? [] : monster.fights ? missingOf(monster) : [NO_FIGHT];
        return lacks.map(option => ({ kind: 'npcs' as const, id: key, name: `${monster!.name} (level ${monster!.level})`, option }));
    });
};

const main = async (): Promise<number> => {
    const known: KnownDead = JSON.parse(readFileSync(KNOWN_HOLLOW, 'utf8'));
    logger.pinoLogger.level = 'silent';
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    const other = process.argv[process.argv.indexOf('--spawns') + 1];
    const others = process.argv.includes('--spawns') ? await loadNpcSpawnConfigurations(resolve(other)) : [];
    const spawned = attackable([...npcSpawns, ...others]).map(({ npcKey }) => npcKey);
    const hollow = hollowIn(new Set([...spawned, ...Object.values(known.npcs).flat().map(String)]));

    let list = known;
    if (process.argv.includes('--trim')) {
        const keys = new Set(hollow.map(({ id, option }) => `${id}|${option}`));
        list = trimmed(known, (_kind, id, option) => keys.has(`${id}|${option}`));
        const count = ({ npcs }: KnownDead): number => Object.values(npcs).flat().length;
        console.log(`Hollow monsters: ${count(known) - count(list)} filled in since the list was written, ${count(list)} left.`);
    }
    const added = notKnown(hollow, known);
    if (process.argv.includes('--add')) {
        list = extended(list, hollow);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_HOLLOW, written(list));
    }
    if (!added.length) {
        console.log('Hollow monsters: no new ones.');
        return 0;
    }
    console.log(`Hollow monsters: ${added.length} new:\n${added.map(line => `  ${line}`).join('\n')}`);
    return process.argv.includes('--add') ? 0 : 1;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
