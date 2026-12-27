import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
    findNpc,
    findObject,
    itemSpawns,
    npcDefinition,
    npcDefinitions,
    npcSpawns,
    objectDefinitions,
    widgets,
} from '@engine/config/config-handler';
import { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import { activateGameWorld } from '@engine/world';
import { Player } from '@engine/world/actor/player/player';
import type { Quest } from '@engine/world/actor/player/quest';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import type { ParentWidget } from '@runejs/filestore';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { SQUARES } from '../dead-clicks/map';
import { type Changing, type KnownVarbits, type Looks, type QuestValues, type Variable, faults, trimmed, written } from './register';

/**
 * `npm run varbits:check [-- --trim]`, after `npm run build`: whether every varbit and varp that changes an object or NPC of the
 * cache is set by something here, or has its reason in known-varbits.json. Prints the others and exits 1. It asks each quest for
 * its variables at every stage its journal knows, so a quest built without setting all its own is found, one whose variable
 * never changes, and one that leaves a look of a thing unseen, or the thing itself out of the world. For the merge gate, not
 * the unit tests: it loads the whole config, the whole map and every plugin.
 *
 * All of the cache's are looked at, on the map or not: a script can put any of them in the world.
 *
 * --trim takes out the reasons for what is set by now. Nothing adds to the list: a reason is for a person to write.
 */
const KNOWN_VARBITS = join('src', 'tools', 'varbits', 'known-varbits.json');

/** Every object on the map, by its number. */
const objectsOnTheMap = (): Set<number> => {
    const placed = new Set<number>();
    for (let x = 0; x < SQUARES.x; x++) {
        for (let y = 0; y < SQUARES.y; y++) {
            for (const { objectId } of filestore.regionStore.getLandscapeFile(x, y)?.landscapeObjects ?? []) {
                placed.add(objectId);
            }
        }
    }
    return placed;
};

const changingThings = (spawned: Set<number>): Changing[] => {
    const found = new Map<Variable, Changing>();
    const placed = objectsOnTheMap();
    const add = (varbit: number, varp: number, thing: string, looks: Omit<Looks, 'thing'>): void => {
        const variable: Variable = varbit >= 0 ? varbit : `varp ${varp}`;
        const whole = varbit >= 0 ? filestore.configStore.varbitStore.getVarbit(varbit)!.index : varp;
        const one = found.get(variable) ?? { variable, varp: whole, things: [], looks: [] };
        one.things.push(thing);
        one.looks!.push({ thing, ...looks });
        found.set(variable, one);
    };
    // The 435's objects, and the mods'
    for (const id of [...filestore.configStore.objectStore.objectArchive.files.keys(), ...objectDefinitions.keys()].map(Number)) {
        const object = findObject(id);
        if (object?.configChangeDest) {
            add(object.varbitId, object.configId, `object ${id}`, { byValue: object.configChangeDest, stands: placed.has(id) });
        }
    }
    for (const id of npcDefinitions.keys()) {
        const npc = npcDefinition(id);
        if (npc?.childrenIds) {
            add(npc.varbitId, npc.settingId, `NPC ${id}`, { byValue: npc.childrenIds, stands: spawned.has(id) });
        }
    }
    return [...found.values()];
};

/** What the cache's quest tab calls a line of it. */
const tabName = (line: number): string | undefined =>
    ((filestore.widgetStore.decodeWidget(widgets.questTab) as ParentWidget).children[line] as { text?: string } | undefined)?.text;

/**
 * What a quest sends at each stage its journal has an entry for, for a player who has done nothing but reach it; and before and after
 * it, which is all that is known of a miniquest, as it has no journal.
 */
const valuesOf = ({ id, name, questTabId, questTabText, journalHandler, varps, stages = [] }: Quest): QuestValues => {
    const sends: QuestValues['sends'] = new Map();
    const player = new Player(null as any, null as any, null as any, 1, 'varbits', 'varbits', true);
    for (const stage of varps ? new Set(['0', ...Object.keys(journalHandler), ...stages.map(String), 'complete']) : []) {
        const quest = new PlayerQuest(id);
        quest.complete = stage === 'complete';
        quest.progress = quest.complete ? 'complete' : Number(stage);
        for (const sent of varps!(quest, player)) {
            const variable = 'varbit' in sent ? sent.varbit : `varp ${sent.varp}`;
            sends.set(variable, (sends.get(variable) ?? new Set()).add(sent.value));
        }
    }
    // The line of the quest tab a quest borrows is another quest's, and a miniquest has none
    const ownLine = questTabText === undefined && questTabId !== undefined;
    return { name, tabName: ownLine ? tabName(questTabId) : undefined, sends };
};

const main = async (): Promise<number> => {
    const known: KnownVarbits = JSON.parse(readFileSync(KNOWN_VARBITS, 'utf8'));
    logger.pinoLogger.level = 'silent';
    // The loader only logs a plugin it cannot load, and its quest would look unbuilt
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
    const spawned = new Set(npcSpawns.map(({ npcKey }) => findNpc(npcKey).gameId));
    // Some plugins read the world as they load, so there is one: empty, and it never ticks
    npcSpawns.length = 0;
    itemSpawns.length = 0;
    await activateGameWorld(new ManualTickDriver());
    if (failures.length) {
        throw new Error(failures.join('\n'));
    }

    const findings = { known, changing: changingThings(spawned), quests: Object.values(questMap).map(valuesOf) };
    if (process.argv.includes('--trim')) {
        const list = written(trimmed(findings));
        if (list !== written(known)) {
            writeFileSync(KNOWN_VARBITS, list);
            console.log('Varbits: the reasons for what is set by now are out of the list.');
        }
    }
    const found = faults({
        ...findings,
        setsSome: file => existsSync(file) && /\b(setVarbit|updateClientConfig)\(/.test(readFileSync(file, 'utf8')),
    });
    console.log(
        found.length
            ? `Varbits: ${found.length} wrong:\n${found.map(line => `  ${line}`).join('\n')}`
            : `Varbits: all ${findings.changing.length} are set, or have their reason.`,
    );
    return found.length ? 1 : 0;
};

main().then(
    code => process.exit(code),
    error => {
        console.error(error);
        process.exit(1);
    },
);
