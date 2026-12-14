import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { AdminClient } from '../../harness/live';
import type { LoginEntry } from '../../plugins/player/login-log';
import { LoginAlerts, type Page } from './login-alerts';

/**
 * Pages the operator, through Claudiverse, when anyone but them logs in to the game server. It reads the server's
 * login log over the admin channel (the ssh tunnel to the Docker host), so no Claudiverse credentials go onto the
 * server. Logins are gathered for --batch seconds and sent as one page; the operator's own name is ignored.
 *
 *   CLAUDIVERSE_URL=... CLAUDIVERSE_TOKEN=... node dist/tools/alerts/login-watch.js \
 *       --admin-port 43690 --ignore promises --self RuneJS-nextgen-quests [--interval 5] [--batch 30]
 *
 * A page is a Claudiverse human request attributed to --self, which must be a running seat with paging on. Only one
 * request per seat is open at a time; a new page updates it and notifies again.
 */

interface Options {
    adminPort: number;
    ignore: string[];
    self: string;
    intervalMs: number;
    batchMs: number;
    stateFile: string;
}

const options = (): Options => {
    const args = process.argv.slice(2);
    const value = (flag: string): string | undefined => {
        const index = args.indexOf(flag);
        return index === -1 ? undefined : args[index + 1];
    };
    const self = value('--self');
    if (!self) {
        throw new Error('--self <seat title> is required: the seat the pages are attributed to');
    }
    return {
        adminPort: Number(value('--admin-port') ?? 43590),
        ignore: (value('--ignore') ?? '').split(',').filter(Boolean),
        self,
        intervalMs: Number(value('--interval') ?? 5) * 1000,
        batchMs: Number(value('--batch') ?? 30) * 1000,
        stateFile: resolve(value('--state') ?? '.dq-staging/login-watch.json'),
    };
};

const log = (message: string): void => {
    console.log(`[login-watch ${new Date().toISOString()}] ${message}`);
};

/** The last login id seen, kept across restarts of the watcher so it neither misses nor repeats logins. */
const readLastId = (file: string): number | null =>
    existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { lastId: number }).lastId : null;

const writeLastId = (file: string, lastId: number): void => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ lastId })}\n`);
};

const page = async (self: string, alert: Page): Promise<void> => {
    const url = process.env.CLAUDIVERSE_URL;
    const token = process.env.CLAUDIVERSE_TOKEN;
    if (!url || !token) {
        throw new Error('CLAUDIVERSE_URL and CLAUDIVERSE_TOKEN must be set');
    }
    const response = await fetch(`${url}/api/human_requests`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ self, summary: alert.summary, detail: alert.detail }),
    });
    if (!response.ok) {
        throw new Error(`Claudiverse answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
};

const main = async (): Promise<void> => {
    const opts = options();
    const alerts = new LoginAlerts({ ignore: opts.ignore, batchMs: opts.batchMs, history: 20 });
    let lastId = readLastId(opts.stateFile);
    log(`watching admin port ${opts.adminPort}, ignoring ${opts.ignore.join(', ') || 'nobody'}, paging as ${opts.self}`);

    for (;;) {
        try {
            const client = await AdminClient.connect(opts.adminPort);
            let found: { latest: number; logins: LoginEntry[] };
            try {
                found = (await client.call('player_logins', { after: lastId ?? 0 })) as typeof found;
            } finally {
                client.close();
            }
            if (lastId === null) {
                // First start: begin from now rather than page about everything since the server started.
                lastId = found.latest;
            } else if (found.latest < lastId) {
                // The server restarted and its ids start again: everything it has is new.
                lastId = 0;
                continue;
            } else if (found.logins.length > 0) {
                alerts.feed(found.logins, Date.now());
                lastId = found.logins[found.logins.length - 1].id;
            }
            writeLastId(opts.stateFile, lastId);
        } catch (error) {
            log(`could not read logins: ${(error as Error).message}`);
        }

        const due = alerts.due(Date.now());
        if (due) {
            try {
                await page(opts.self, due);
                alerts.sent();
                log(`paged: ${due.summary}`);
            } catch (error) {
                // Kept for the next round: a page that did not go out is retried.
                log(`page failed, will retry: ${(error as Error).message}`);
            }
        }
        await new Promise(done => setTimeout(done, opts.intervalMs));
    }
};

main().catch(error => {
    log(`stopped: ${(error as Error).message}`);
    process.exit(1);
});
