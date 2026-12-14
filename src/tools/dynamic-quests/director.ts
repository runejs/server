import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join, resolve } from 'path';
import { promisify } from 'util';
import { AdminClient } from '../../harness/live';

/**
 * The dynamic quests' director: keeps a game-master seat for every player with open frontiers and a keeper seat
 * for every quest with staged beats, through Claudiverse, and wakes them when there is work. It is a loop, not a
 * Claude instance, and it holds no quest state: the game server's quest service is the only truth. See
 * RuneJS/DYNAMIC-QUESTS-PLAN.md section 4.5.
 *
 * Run from the server folder, with the Claudiverse credentials in the environment (a Claudiverse seat has them):
 *
 *   CLAUDIVERSE_URL=... CLAUDIVERSE_TOKEN=... node dist/tools/dynamic-quests/director.js \
 *       --admin-port 43610 [--interval 10] [--seats <dir>] [--model <id>] [--cv-spawn <cv-spawn.sh>] [--seat-mcp <cfg>] [--once]
 *
 * Seats are titled `dq-gm-<player>` and `dq-keeper-<quest>`. A game master works in an empty folder of its own under
 * `--seats`; the keeper works in this server checkout, where it commits what it merges.
 */

const run = promisify(execFile);

interface Options {
    adminPort: number;
    interval: number;
    seatsDir: string;
    cvSpawn: string;
    seatMcp?: string;
    /** The model seats run on. Always passed: a seat runtime's own default may be a model the seat cannot use. */
    model: string;
    once: boolean;
}

interface CvSession {
    id: number;
    title: string;
    status: string;
    /** `disconnected` once the seat's process is gone, while `status` can still say running. */
    activity?: string;
}

/** How long after a spawn or a wake before the same seat is woken again. */
const WAKE_GAP_MS = 60_000;

const options = (): Options => {
    const args = process.argv.slice(2);
    const value = (flag: string): string | undefined => {
        const index = args.indexOf(flag);
        return index === -1 ? undefined : args[index + 1];
    };
    return {
        adminPort: Number(value('--admin-port') ?? process.env.RUNEJS_ADMIN_PORT ?? 43590),
        interval: Number(value('--interval') ?? 10),
        seatsDir: resolve(value('--seats') ?? join('..', 'seats')),
        cvSpawn: value('--cv-spawn') ?? join(homedir(), 'Documents', 'projects', 'claudiverse', 'orchestrator', 'cv-spawn.sh'),
        seatMcp: value('--seat-mcp'),
        model: value('--model') ?? 'claude-opus-5-5',
        once: args.includes('--once'),
    };
};

class Claudiverse {
    private readonly url: string;
    private readonly token: string;

    public constructor() {
        const url = process.env.CLAUDIVERSE_URL;
        const token = process.env.CLAUDIVERSE_TOKEN;
        if (!url || !token) {
            throw new Error('CLAUDIVERSE_URL and CLAUDIVERSE_TOKEN must be set');
        }
        this.url = url.replace(/\/$/, '');
        this.token = token;
    }

    public async running(title: string): Promise<CvSession | null> {
        const response = await fetch(`${this.url}/api/sessions?title=${encodeURIComponent(title)}`, {
            headers: { Authorization: `Bearer ${this.token}` },
        });
        if (!response.ok) {
            throw new Error(`Claudiverse sessions: HTTP ${response.status}`);
        }
        const { sessions } = (await response.json()) as { sessions?: CvSession[] };
        return (
            (sessions ?? []).find(
                session => session.title === title && session.status === 'running' && session.activity !== 'disconnected',
            ) ?? null
        );
    }

    /** Sends a message to an idle seat; a busy seat refuses it, and finds the work itself on its next call. */
    public async wake(session: CvSession, text: string): Promise<string> {
        const response = await fetch(`${this.url}/api/notify/send`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ session_id: session.id, content: text, self: 'dq-director' }),
        });
        const body = (await response.json().catch(() => ({}))) as { status?: string };
        return body.status ?? `HTTP ${response.status}`;
    }
}

class Director {
    private readonly lastTouched = new Map<string, number>();
    private readonly cv = new Claudiverse();

    public constructor(private readonly options: Options) {}

    public async pass(): Promise<void> {
        const frontiers = (await this.admin('dq_frontiers', { status: 'queued' })) as { player: string; priority: string }[];
        const staged = (await this.admin('dq_staged')) as { quest: string }[];

        const players = new Map<string, number>();
        for (const frontier of frontiers) {
            players.set(frontier.player, (players.get(frontier.player) ?? 0) + 1);
        }
        for (const [player, count] of players) {
            await this.ensure(
                `dq-gm-${player}`,
                join(this.options.seatsDir, `gm-${player}`),
                'game-master.md',
                { player },
                `[dq-director] ${count} frontier(s) are open for ${player}. Drain them with dq_next_frontier (player "${player}").`,
            );
        }

        const quests = new Map<string, number>();
        for (const file of staged) {
            quests.set(file.quest, (quests.get(file.quest) ?? 0) + 1);
        }
        for (const [quest, count] of quests) {
            await this.ensure(
                `dq-keeper-${quest.replace(/^dq:/, '')}`,
                process.cwd(),
                'keeper.md',
                { quest },
                `[dq-director] ${count} staged beat(s) of ${quest} await you. Merge or reject them.`,
            );
        }
    }

    /** Wakes the seat if it is running, spawns it if not; neither more often than once a minute. */
    private async ensure(title: string, workdir: string, brief: string, fill: Record<string, string>, wake: string): Promise<void> {
        const now = Date.now();
        if (now - (this.lastTouched.get(title) ?? 0) < WAKE_GAP_MS) {
            return;
        }
        this.lastTouched.set(title, now);

        const session = await this.cv.running(title);
        if (session) {
            const status = await this.cv.wake(session, wake);
            log(`woke ${title}: ${status}`);
            return;
        }

        mkdirSync(workdir, { recursive: true });
        // Briefs live with the staging data, never in a seat's working folder: the keeper's is this checkout.
        const briefs = resolve('.dq-staging', 'briefs');
        mkdirSync(briefs, { recursive: true });
        const promptFile = join(briefs, `${title}.md`);
        writeFileSync(promptFile, render(brief, fill));
        const spawnArgs = [
            workdir,
            '--title',
            title,
            '--model',
            this.options.model,
            '--mcp',
            this.questsMcpConfig(),
            '--prompt-file',
            promptFile,
        ];
        if (this.options.seatMcp) {
            spawnArgs.push('--mcp', this.options.seatMcp);
        }
        await run(this.options.cvSpawn, spawnArgs, { timeout: 120_000 });
        log(`spawned ${title} in ${workdir}`);
    }

    /** The MCP config that gives a seat the `runejs-quests` tools against this server. */
    private questsMcpConfig(): string {
        const file = resolve('.dq-staging', 'runejs-quests.mcp.json');
        mkdirSync(resolve('.dq-staging'), { recursive: true });
        writeFileSync(
            file,
            JSON.stringify(
                {
                    mcpServers: {
                        // The server code logs to descriptor 1, so the MCP transport gets descriptor 3 and the logs
                        // stderr, as the npm scripts do; started plainly, the server never answers the handshake.
                        'runejs-quests': {
                            command: '/bin/sh',
                            args: ['-c', `exec "${process.execPath}" "${resolve('dist', 'tools', 'dynamic-quests', 'mcp.js')}" 3>&1 1>&2`],
                            env: { RUNEJS_ADMIN_PORT: String(this.options.adminPort) },
                        },
                    },
                },
                null,
                2,
            ),
        );
        return file;
    }

    private async admin(op: string, params: Record<string, unknown> = {}): Promise<unknown> {
        const client = await AdminClient.connect(this.options.adminPort);
        try {
            return await client.call(op, params);
        } finally {
            client.close();
        }
    }
}

const render = (brief: string, fill: Record<string, string>): string => {
    const path = join('data', 'quests', 'briefs', brief);
    if (!existsSync(path)) {
        throw new Error(`no brief ${path}: run the director from the server folder`);
    }
    return readFileSync(path, 'utf8').replace(/\{\{(\w+)\}\}/g, (match, name: string) => fill[name] ?? match);
};

const log = (message: string): void => {
    process.stderr.write(`[dq-director ${new Date().toISOString()}] ${message}\n`);
};

const main = async (): Promise<void> => {
    const settings = options();
    const director = new Director(settings);
    for (;;) {
        try {
            await director.pass();
        } catch (error) {
            log(`pass failed: ${(error as Error).message}`);
        }
        if (settings.once) {
            return;
        }
        await new Promise(wait => setTimeout(wait, settings.interval * 1000));
    }
};

main().then(
    () => process.exit(0),
    error => {
        log((error as Error).stack ?? String(error));
        process.exit(1);
    },
);
