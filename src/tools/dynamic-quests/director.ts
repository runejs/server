import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join, resolve } from 'path';
import { promisify } from 'util';
import { AdminClient } from '../../harness/live';
import { type LastWake, shouldWake } from './wake-policy';

/**
 * The dynamic quests' director: keeps a game-master seat for every player with open frontiers and a keeper seat
 * for every quest with staged beats, through Claudiverse, and wakes them when there is work. It is a loop, not a
 * Claude instance, and it holds no quest state: the game server's quest service is the only truth. See
 * RuneJS/DYNAMIC-QUESTS-PLAN.md section 4.5.
 *
 * Run from the server folder, with the Claudiverse credentials in the environment (a Claudiverse seat has them):
 *
 *   CLAUDIVERSE_URL=... CLAUDIVERSE_TOKEN=... node dist/tools/dynamic-quests/director.js \
 *       --admin-port 43610 [--interval 10] [--seats <dir>] [--model <id>] [--max-seats 5] [--fleet runejs]
 *       [--runtime <claude bin>] [--cv-spawn <cv-spawn.sh>] [--seat-mcp <cfg>] [--remote-canon] [--once]
 *
 * With the server on the Docker host (deploy/host), point --admin-port at deploy/host/tunnel.sh's local port and
 * pass --remote-canon, so the keeper copies canon from the host before it commits.
 *
 * Seats are spawned through the Claudiverse account pool (--pooled), in the `runejs` fleet, on the stock+mod
 * runtime, at most --max-seats alive and at least ten seconds apart; Claudiverse has no per-fleet cap of its own.
 * A seat is stopped by killing its tmux session by exact name (`tmux kill-session -t "=<title>"`), never by pkill
 * on a pattern; its title stays held for up to ~40 minutes, so a respawn takes a suffixed title.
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
    /** The model seats run on. Always passed: without it a seat takes whatever the shared settings last held. */
    model: string;
    /** The Claudiverse fleet the seats belong to. */
    fleet: string;
    /** The Claude Code runtime seats start with: the current Claude Code with the claudiverse mod. */
    runtime: string;
    /** The most quest seats alive at once; Claudiverse has no cap of its own per fleet. */
    maxSeats: number;
    /** The game server runs elsewhere (deploy/host): the keeper copies canon here with canon.sh before committing. */
    remoteCanon: boolean;
    once: boolean;
}

interface CvSession {
    id: number;
    title: string;
    status: string;
    /** `disconnected` once the seat's process is gone, while `status` can still say running. */
    activity?: string;
}

/** The least time between two spawns: each Claude Code start is a burst of work for this machine. */
const SPAWN_GAP_MS = 10_000;

/** How many titles to try when a seat's title is still held by an ended seat (Claudiverse clears those within ~40 minutes). */
const TITLE_SUFFIXES = 9;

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
        fleet: value('--fleet') ?? 'runejs',
        runtime: value('--runtime') ?? join(homedir(), '.claudiverse', 'runtimes', 'stock+mod', 'current'),
        maxSeats: Number(value('--max-seats') ?? 5),
        remoteCanon: args.includes('--remote-canon'),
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

    /** The sessions with exactly this title. */
    public async titled(title: string): Promise<CvSession[]> {
        const response = await fetch(`${this.url}/api/sessions?title=${encodeURIComponent(title)}`, {
            headers: { Authorization: `Bearer ${this.token}` },
        });
        if (!response.ok) {
            throw new Error(`Claudiverse sessions: HTTP ${response.status}`);
        }
        const { sessions } = (await response.json()) as { sessions?: CvSession[] };
        return (sessions ?? []).filter(session => session.title === title);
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

/** A seat that is running and connected. A killed seat can read running, with activity disconnected, for a while. */
const live = (session: CvSession): boolean => session.status === 'running' && session.activity !== 'disconnected';

/** Claudiverse titles are 1-64 of [A-Za-z0-9._-]. */
const safeTitle = (title: string): string => title.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);

class Director {
    private readonly lastWake = new Map<string, LastWake>();
    private readonly cv = new Claudiverse();
    /** The live seat behind each base title, once found or spawned. */
    private readonly seats = new Map<string, CvSession>();
    private lastSpawn = 0;

    public constructor(private readonly options: Options) {}

    public async pass(): Promise<void> {
        const frontiers = (await this.admin('dq_frontiers', { status: 'queued' })) as { id: string; player: string; priority: string }[];
        const staged = (await this.admin('dq_staged')) as { quest: string }[];

        const players = new Map<string, string[]>();
        for (const frontier of frontiers) {
            players.set(frontier.player, [...(players.get(frontier.player) ?? []), frontier.id]);
        }
        for (const [player, ids] of players) {
            await this.ensure(
                safeTitle(`dq-gm-${player}`),
                join(this.options.seatsDir, `gm-${player}`),
                'game-master.md',
                { player },
                `[dq-director] ${ids.length} frontier(s) are open for ${player}. Drain them with dq_next_frontier (player "${player}").`,
                [...ids].sort().join(','),
            );
        }

        const quests = new Map<string, number>();
        for (const file of staged) {
            quests.set(file.quest, (quests.get(file.quest) ?? 0) + 1);
        }
        const signals = new Map(
            ((await this.admin('dq_signals')) as { quest: string; signals: number }[]).map(summary => [summary.quest, summary.signals]),
        );
        for (const quest of new Set([...quests.keys(), ...signals.keys()])) {
            const work = [
                quests.has(quest) ? `${quests.get(quest)} staged beat(s) of ${quest} await you: merge or reject them.` : '',
                signals.has(quest) ? `${signals.get(quest)} observation signal(s) in ${quest}: read dq_observations and settle each.` : '',
            ];
            await this.ensure(
                safeTitle(`dq-keeper-${quest.replace(/^dq:/, '')}`),
                process.cwd(),
                'keeper.md',
                {
                    quest,
                    canonStep: this.options.remoteCanon
                        ? 'The game server runs on another machine and writes canon there: first run `deploy/host/canon.sh pull` to copy it here. Then commit'
                        : 'Commit',
                },
                `[dq-director] ${work.filter(Boolean).join(' ')}`,
                JSON.stringify([
                    staged
                        .filter(file => file.quest === quest)
                        .map(file => JSON.stringify(file))
                        .sort(),
                    signals.get(quest) ?? 0,
                ]),
            );
        }
    }

    /**
     * Wakes the seat if it is alive, spawns it if not, when its work changed (see wake-policy.ts). A seat stays
     * alive between turns (an idle seat costs nothing), so a spawn only happens for a new player or quest, or after a
     * seat ended. Spawns are spaced and capped.
     */
    private async ensure(
        base: string,
        workdir: string,
        brief: string,
        fill: Record<string, string>,
        wake: string,
        work: string,
    ): Promise<void> {
        const now = Date.now();
        if (!shouldWake(this.lastWake.get(base), work, now)) {
            return;
        }
        const touched = { at: now, work };

        const seat = await this.liveSeat(base);
        if (seat) {
            this.lastWake.set(base, touched);
            const status = await this.cv.wake(seat, wake);
            log(`woke ${seat.title}: ${status}`);
            return;
        }

        if (now - this.lastSpawn < SPAWN_GAP_MS) {
            return;
        }
        const alive = await this.liveSeatCount();
        if (alive >= this.options.maxSeats) {
            log(`not spawning for ${base}: ${alive} quest seats are alive, the most allowed (--max-seats)`);
            // Could not spawn: try again next minute, whatever the work
            this.lastWake.set(base, { at: now, work: '' });
            return;
        }
        const title = await this.freeTitle(base);
        if (!title) {
            log(`not spawning for ${base}: every suffixed title is still held by an ended seat`);
            // Could not spawn: try again next minute, whatever the work
            this.lastWake.set(base, { at: now, work: '' });
            return;
        }
        this.lastWake.set(base, touched);
        this.lastSpawn = now;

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
            // Through the account pool, paced across accounts, rather than on the operator's own login.
            '--pooled',
            '--fleet',
            this.options.fleet,
            '--origin',
            'spawn',
            '--bin',
            this.options.runtime,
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

    /** The live seat for a base title: any live one under the base or a suffixed title. */
    private async liveSeat(base: string): Promise<CvSession | null> {
        for (const title of titlesFor(base)) {
            const found = (await this.cv.titled(title)).find(live);
            if (found) {
                this.seats.set(base, found);
                return found;
            }
        }
        this.seats.delete(base);
        return null;
    }

    /** The first title for a base that no running session holds, live or ended. */
    private async freeTitle(base: string): Promise<string | null> {
        for (const title of titlesFor(base)) {
            if (!(await this.cv.titled(title)).some(session => session.status === 'running')) {
                return title;
            }
        }
        return null;
    }

    /** How many of the seats this director knows of are still alive. */
    private async liveSeatCount(): Promise<number> {
        let count = 0;
        for (const seat of this.seats.values()) {
            if ((await this.cv.titled(seat.title)).some(live)) {
                count++;
            }
        }
        return count;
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

const titlesFor = (base: string): string[] => [base, ...Array.from({ length: TITLE_SUFFIXES - 1 }, (_, i) => `${base}-${i + 2}`)];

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
