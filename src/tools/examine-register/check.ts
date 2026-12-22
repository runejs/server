import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { itemMap, npcSpawns } from '@engine/config/config-handler';
import { loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { ExamineCache } from '@engine/world/config/examine-data';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { type Dead, type KnownDead, extended, notKnown, trimmed, written } from '../dead-clicks/known';
import { SQUARES } from '../dead-clicks/map';
import { type Examined, examinedItem, examinedNpcs, examinedObject, isNote, lacks, npcKeys, objectForms } from './examined';

/**
 * `npm run examine:check [-- --trim | --add] [--spawns <npc-spawns folder>]`, after `npm run build`: whether everything the client
 * offers Examine on, among the map's objects, the spawned NPCs and the items, says something, or is among what known-silent.json
 * has. Prints the ones that are new and exits 1. Bank notes, which one rule is to answer for, are left out.
 *
 * --trim takes out what has a text by now. It can add nothing, and writes the file only when something goes.
 * --add puts the new ones in: say so in the merge. Then it exits 0.
 * --spawns looks at another checkout's spawns as well, so that the list can have a branch's before its merge.
 */
const KNOWN_SILENT = join('src', 'tools', 'examine-register', 'known-silent.json');
const KINDS = { object: 'objects', npc: 'npcs', item: 'items' } as const;

const everything = function* (npcs: string[], texts: ExamineCache): Generator<Examined> {
    const placed = new Set<number>();
    for (let x = 0; x < SQUARES.x; x++) {
        for (let y = 0; y < SQUARES.y; y++) {
            for (const { objectId } of filestore.regionStore.getLandscapeFile(x, y)?.landscapeObjects ?? []) {
                placed.add(objectId);
            }
        }
    }
    for (const id of placed) {
        yield* objectForms(id).map(form => examinedObject(form, texts));
    }
    for (const key of npcs) {
        yield* examinedNpcs(key, texts);
    }
    for (const key of Object.keys(itemMap).filter(key => itemMap[key].name && !isNote(key))) {
        yield examinedItem(key, texts);
    }
};

const main = async (): Promise<number> => {
    const known: KnownDead = JSON.parse(readFileSync(KNOWN_SILENT, 'utf8'));
    logger.pinoLogger.level = 'silent';
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    const texts = new ExamineCache();
    const others = process.argv.includes('--spawns')
        ? await loadNpcSpawnConfigurations(resolve(process.argv[process.argv.indexOf('--spawns') + 1]))
        : [];
    const silent = new Map<string, Dead>();
    for (const thing of everything(npcKeys([...npcSpawns, ...others]), texts)) {
        const lack = lacks(thing);
        if (lack) {
            const { kind, id, name } = thing;
            silent.set(`${KINDS[kind]}|${id}`, { kind: KINDS[kind], id, name, option: 'examine' });
        }
    }

    let list = known;
    if (process.argv.includes('--trim')) {
        // An NPC this checkout does not spawn stays while it still has no text
        list = trimmed(known, (kind, id) => silent.has(`${kind}|${id}`) || (kind === 'npcs' && !texts.getNpc(Number(id))));
        const count = (all: KnownDead): number =>
            Object.values(all)
                .flatMap(kind => Object.values(kind))
                .flat().length;
        console.log(`Examine: ${count(known) - count(list)} say something since the list was written, ${count(list)} left.`);
    }
    const added = notKnown([...silent.values()], known);
    if (process.argv.includes('--add')) {
        list = extended(list, [...silent.values()]);
    }
    if (written(list) !== written(known)) {
        writeFileSync(KNOWN_SILENT, written(list));
    }
    if (!added.length) {
        console.log('Examine: nothing new is silent.');
        return 0;
    }
    console.log(`Examine: ${added.length} new, which say nothing:\n${added.map(line => `  ${line}`).join('\n')}`);
    return process.argv.includes('--add') ? 0 : 1;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
