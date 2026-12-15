import { setupConfig } from '@server/game/game-server';
import { configCatalog } from '../../plugins/quests/dynamic/registry';
import { dynamicQuestRoot, readQuestDirectories } from '../../plugins/quests/dynamic/store';
import { type Finding, validateQuest, validateWorld } from '../../plugins/quests/dynamic/validate';
import { outputStream } from '../item-config/output';

/**
 * Checks every dynamic quest the way the server does when it loads them, against this checkout's configs and cache,
 * and prints one JSON document: per quest, its schema problems or its findings. Exits non-zero when any quest would
 * not load. Run from the server directory:
 *
 *   npm run -s quests -- validate [--root <quest dir>]
 */
const main = async (): Promise<number> => {
    const [command, ...rest] = process.argv.slice(2);
    if (command !== 'validate') {
        process.stderr.write('usage: quests validate [--root <quest dir>]\n');
        return 2;
    }

    const rootFlag = rest.indexOf('--root');
    const root = rootFlag === -1 ? dynamicQuestRoot() : rest[rootFlag + 1];

    if (!(await setupConfig())) {
        return 2;
    }

    const report = readQuestDirectories(root).map(loaded => {
        // The same checks the server makes at load: the quest with its cutscenes, and its world
        const findings: Finding[] = loaded.quest
            ? [...validateQuest(loaded.quest, configCatalog), ...validateWorld(loaded.world, loaded.quest, configCatalog)]
            : [];
        return {
            directory: loaded.directory,
            quest: loaded.quest?.id ?? null,
            beats: loaded.quest?.list.length ?? 0,
            cutscenes: loaded.quest?.cutscenes.length ?? 0,
            loads: loaded.quest !== null && !findings.some(finding => finding.severity === 'error'),
            problems: loaded.problems,
            findings,
        };
    });

    // Wait for the write: a pipe flushes asynchronously, and the process must not end before it has.
    await new Promise<void>(resolve => outputStream().write(`${JSON.stringify(report, null, 2)}\n`, () => resolve()));
    return report.every(quest => quest.loads) ? 0 : 1;
};

main().then(
    code => {
        process.exitCode = code;
        // The cache and config loaders leave nothing pending that should keep the process alive.
        process.exit();
    },
    error => {
        process.stderr.write(`${(error as Error).stack ?? error}\n`);
        process.exit(2);
    },
);
