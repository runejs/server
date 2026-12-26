import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { findNpc, npcMap, npcSpawns } from '@engine/config/config-handler';
import { loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { logger } from '@runejs/common';
import { loadServerConfiguration } from '@server/game/game-server';
import { type Dead, type KnownDead, extended, notKnown, trimmed, written } from '../dead-clicks/known';
import { type KnownDropless, leavesBonesAlone, stillDropless, unexplained, writtenDropless } from './dropless';
import { type Field, isAttackable, missingOf, offItsLevel } from './monsters';
import { attackable, monsterReader } from './spawned';

/**
 * `npm run monsters:check [-- --trim | --add] [--spawns <npc-spawns folder>]`, after `npm run build`: whether every spawned NPC that offers Attack has a
 * fight, and every value of one that fights is somebody's word, or is among what known-hollow.json has. Prints the ones that
 * are new and exits 1.
 *
 * One that drops nothing at all needs a reason, written by a person: in its own config if that is right (___nothing), or in
 * known-dropless.json if its drops are still to come. One that leaves bones or ashes alone needs one in known-bones-only.json: so no
 * import loses a table unseen. One whose numbers do not make the level our cache shows, spawned or not, needs one in known-levels.json: so none
 * comes in with the numbers of a later year unseen.
 *
 * --trim takes out what is filled in by now. It can add nothing, keeps a monster this checkout does not spawn (a branch's,
 * before its merge) while it lacks it still, and writes the file only when something goes.
 * --add puts the new ones in, for a monster whose fight comes later: say so in the merge. Then it exits 0. It gives no reason
 * for one that drops nothing: that still exits 1.
 * --spawns looks at another checkout's spawns as well, so that the list can have a branch's before its merge.
 */
const KNOWN_HOLLOW = join('src', 'tools', 'hollow-monsters', 'known-hollow.json');
const KNOWN_DROPLESS = join('src', 'tools', 'hollow-monsters', 'known-dropless.json');
const KNOWN_BONES_ONLY = join('src', 'tools', 'hollow-monsters', 'known-bones-only.json');
const KNOWN_LEVELS = join('src', 'tools', 'hollow-monsters', 'known-levels.json');
const NO_FIGHT = 'fight';
const NO_DROPS: Field = 'drops';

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
    const reasons: KnownDropless = JSON.parse(readFileSync(KNOWN_DROPLESS, 'utf8'));
    logger.pinoLogger.level = 'silent';
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    const other = process.argv[process.argv.indexOf('--spawns') + 1];
    const others = process.argv.includes('--spawns') ? await loadNpcSpawnConfigurations(resolve(other)) : [];
    const spawned = attackable([...npcSpawns, ...others]).map(({ npcKey }) => npcKey);
    const listed = [...Object.values(known.npcs).flat().map(String), ...Object.values(reasons).flat()];
    const all = hollowIn(new Set([...spawned, ...listed]));
    const hollow = all.filter(({ option }) => option !== NO_DROPS);
    const dropless = new Map(all.filter(({ option }) => option === NO_DROPS).map(({ id, name }) => [String(id), name]));

    const bonesOnly: KnownDropless = JSON.parse(readFileSync(KNOWN_BONES_ONLY, 'utf8'));
    const leavesBones = (key: string): boolean => leavesBonesAlone(findNpc(key)?.dropTable ?? []);

    const levels: KnownDropless = JSON.parse(readFileSync(KNOWN_LEVELS, 'utf8'));
    const read = monsterReader();
    const offLevel = new Map(
        Object.keys(npcMap)
            .filter(isAttackable)
            .map(key => [key, read(key)] as const)
            .filter(([, monster]) => monster && offItsLevel(monster)),
    );

    let list = known;
    if (process.argv.includes('--trim')) {
        const keys = new Set(hollow.map(({ id, option }) => `${id}|${option}`));
        list = trimmed(known, (_kind, id, option) => keys.has(`${id}|${option}`));
        const count = ({ npcs }: KnownDead): number => Object.values(npcs).flat().length;
        console.log(`Hollow monsters: ${count(known) - count(list)} filled in since the list was written, ${count(list)} left.`);
        const left = stillDropless(reasons, key => dropless.has(key));
        console.log(`Without drops yet: ${Object.values(left).flat().length} left.`);
        if (writtenDropless(left) !== writtenDropless(reasons)) {
            writeFileSync(KNOWN_DROPLESS, writtenDropless(left));
        }
        const bones = stillDropless(bonesOnly, leavesBones);
        console.log(`With bones alone: ${Object.values(bones).flat().length} left.`);
        if (writtenDropless(bones) !== writtenDropless(bonesOnly)) {
            writeFileSync(KNOWN_BONES_ONLY, writtenDropless(bones));
        }
        const off = stillDropless(levels, key => offLevel.has(key));
        console.log(`Off their level: ${Object.values(off).flat().length} left.`);
        if (writtenDropless(off) !== writtenDropless(levels)) {
            writeFileSync(KNOWN_LEVELS, writtenDropless(off));
        }
    }
    const added = notKnown(hollow, known);
    if (process.argv.includes('--add')) {
        list = extended(list, hollow);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_HOLLOW, written(list));
    }
    if (added.length) {
        console.log(`Hollow monsters: ${added.length} new:\n${added.map(line => `  ${line}`).join('\n')}`);
    } else {
        console.log('Hollow monsters: no new ones.');
    }
    const silent = unexplained(dropless.keys(), reasons);
    if (silent.length) {
        const lines = silent.map(key => `  ${key} (${dropless.get(key)})`).join('\n');
        console.log(`Drop nothing, and nobody says why: ${silent.length}. Give each its drops, or a reason (dropless.ts):\n${lines}`);
    }
    const bare = unexplained(new Set(spawned.filter(leavesBones)), bonesOnly);
    if (bare.length) {
        const lines = bare.map(key => `  ${key} (${findNpc(key)?.name})`).join('\n');
        console.log(
            `Leave bones alone, and nobody says why: ${bare.length}. Give each its drops, or a reason (known-bones-only.json):\n${lines}`,
        );
    }
    const odd = unexplained(offLevel.keys(), levels);
    if (odd.length) {
        const lines = odd.map(
            key =>
                `  ${key} (${offLevel.get(key)!.name}): level ${offLevel.get(key)!.level}, its numbers make ${offLevel.get(key)!.statsMake}`,
        );
        console.log(
            `Off the cache's level, and nobody says why: ${odd.length}. Give each the numbers of 2006, or a reason (known-levels.json):\n${lines.join('\n')}`,
        );
    }
    return silent.length || bare.length || odd.length || (added.length && !process.argv.includes('--add')) ? 1 : 0;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
