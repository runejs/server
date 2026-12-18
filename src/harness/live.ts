import { existsSync, mkdtempSync } from 'fs';
import { type Socket, createConnection } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { createInterface } from 'readline';

import type { SkillName } from '@engine/world/actor/skills';
import type { Item } from '@engine/world/items/item';
import { ensureClientCache, serverCacheDir } from './client/client-cache';
import { writeClientConfig } from './client/client-config';
import { ClientProcess } from './client/client-process';
import { type Advance, type Clock, type Observation, type Until, type UntilOptions, advanceUntil } from './clock';
import { sessionUsername } from './identity';
import { PlayerChannel } from './player';
import type { PlayerPlacement } from './save';
import type { PlayerTruth } from './truth';

/**
 * Live mode: the same headless client and the same Player channel, against a server that ticks on its own,
 * such as the one a person is playing on in a window next door. Time is measured in real server ticks, counted
 * from the sync updates the server sends at the end of every tick, so observations stay tick-tagged.
 */

const LOGIN_SCREEN = 10;
const POLL_MS = 100;
const STARTUP_TIMEOUT_MS = 90000;
const LOGIN_TIMEOUT_MS = 30000;

interface LiveStatus {
    gameStatus: number;
    inGame: boolean;
    tick: number;
    error: string | null;
}

interface LiveTickResult extends LiveStatus {
    observations: Observation[];
}

export class LiveClock implements Clock {
    private lastTick = 0;

    public constructor(private readonly client: ClientProcess) {}

    public get tick(): number {
        return this.lastTick;
    }

    /**
     * Waits for the server to complete `ticks` more ticks, then reports what the client observed meanwhile.
     */
    public async advance(ticks: number = 1): Promise<Advance> {
        const result = await this.client.call<LiveTickResult>('tick', { ticks });
        this.lastTick = result.tick;
        return { tick: result.tick, observations: result.observations };
    }

    public until(options: UntilOptions): Promise<Until> {
        return advanceUntil(() => this.advance(1), options);
    }
}

/**
 * The privileged admin channel of a running server, as the Director's methods.
 */
export class AdminClient {
    private readonly pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
    private nextId = 1;

    private constructor(private readonly socket: Socket) {
        // A reset (the server restarting) must not take down whoever holds the client: the close below rejects
        // every call still waiting, and the error itself has nothing more to say.
        createInterface({ input: socket })
            .on('line', line => this.receive(line))
            .on('error', () => undefined);
        socket.on('error', () => undefined);
        socket.on('close', () => {
            for (const waiting of this.pending.values()) {
                waiting.reject(new Error('The admin connection closed.'));
            }
            this.pending.clear();
        });
    }

    public static connect(port: number, host: string = '127.0.0.1'): Promise<AdminClient> {
        return new Promise((resolvePromise, reject) => {
            const socket = createConnection({ host, port });
            socket.setNoDelay(true);
            socket.once('connect', () => resolvePromise(new AdminClient(socket)));
            socket.once('error', reject);
        });
    }

    public call<T = any>(op: string, params: Record<string, unknown> = {}): Promise<T> {
        const id = this.nextId++;
        return new Promise<T>((resolvePromise, reject) => {
            this.pending.set(id, { resolve: resolvePromise, reject });
            this.socket.write(`${JSON.stringify({ id, op, ...params })}\n`);
        });
    }

    public status(): Promise<{
        tick: number;
        players: Array<{ username: string; position: { x: number; y: number; level: number }; rights: string }>;
    }> {
        return this.call('status');
    }

    public truth(username: string): Promise<PlayerTruth> {
        return this.call('truth', { username });
    }

    /**
     * Spawns an NPC, in a private instance when `instance` names one (from instanceCreate). A tile the NPC could not
     * stand on is refused unless `force`.
     */
    public spawnNpc(
        npc: string | number,
        at: { x: number; y: number; level?: number },
        face?: string,
        options: { instance?: string; force?: boolean } = {},
    ): Promise<{ index: number; id: number; key: string; instance: string }> {
        return this.call('spawn_npc', { npc, at, face, ...options });
    }

    public spawnObject(object: { id: number; at: { x: number; y: number; level?: number }; type?: number; orientation?: number }) {
        return this.call('spawn_object', object);
    }

    public giveItem(username: string, item: number | Item) {
        return this.call('give_item', { username, item });
    }

    public setSkill(username: string, skill: SkillName, level: number) {
        return this.call('set_skill', { username, skill, level });
    }

    /** Teleports a player; with `instance`, within their own private instance, which stays open. */
    public teleport(username: string, at: { x: number; y: number; level?: number }, instance?: string) {
        return this.call('teleport', { username, at, ...(instance === undefined ? {} : { instance }) });
    }

    /**
     * Opens a private copy of the place around a tile for a player and puts them in it: what is spawned there with its
     * id lives only there. It closes when they leave it or log out, or on instanceClose.
     */
    public instanceCreate(
        username: string,
        around: { x: number; y: number; level?: number },
        size: { chunks?: number; width?: number; height?: number } = {},
    ): Promise<{ id: string; owner: string; bounds: { x: number; y: number; w: number; h: number; level?: number } }> {
        const { chunks, ...tiles } = size;
        return this.call('instance_create', {
            username,
            around,
            ...(chunks === undefined ? {} : { chunks }),
            ...(Object.keys(tiles).length === 0 ? {} : { size: tiles }),
        });
    }

    public instanceClose(id: string): Promise<{ closed: string }> {
        return this.call('instance_close', { instance: id });
    }

    public instanceList(): Promise<Array<{ id: string; owner: string }>> {
        return this.call('instance_list');
    }

    public message(username: string, text: string) {
        return this.call('message', { username, text });
    }

    /**
     * Logs a player out server-side, which also clears a ghost left by a client that died without disconnecting.
     */
    public kick(username: string) {
        return this.call('kick', { username });
    }

    /**
     * Makes sure `username` can log in as a returning player: writes a placed save if there is none, and leaves an
     * existing account untouched.
     */
    public ensureAccount(username: string, placement: PlayerPlacement = {}): Promise<{ username: string; created: boolean }> {
        return this.call('ensure_account', { username, ...placement });
    }

    public close(): void {
        this.socket.destroy();
    }

    private receive(line: string): void {
        let parsed: { id?: number; result?: unknown; error?: string };
        try {
            parsed = JSON.parse(line);
        } catch {
            return;
        }
        const waiting = parsed.id === undefined ? undefined : this.pending.get(parsed.id);
        if (!waiting) {
            return;
        }
        this.pending.delete(parsed.id!);
        if (parsed.error !== undefined) {
            waiting.reject(new Error(parsed.error));
        } else {
            waiting.resolve(parsed.result);
        }
    }
}

export interface LiveOptions {
    host?: string;
    gamePort: number;
    /**
     * The server's admin channel, if it has one configured. Without it there is no Director: only the player.
     */
    adminPort?: number;
    /**
     * The account to log in as. Defaults to this Claude Code session's own account (`sessionUsername()`), which is
     * created through the admin channel when it does not exist yet. Without an admin channel the account has to
     * be named here and already exist on the server.
     */
    username?: string;
    /**
     * Defaults to the username.
     */
    password?: string;
    log?: (line: string) => void;
}

const sleep = (ms: number) => new Promise<void>(resolvePromise => setTimeout(resolvePromise, ms));

export class LiveSession {
    private constructor(
        private readonly client: ClientProcess,
        public readonly username: string,
        public readonly player: PlayerChannel,
        public readonly time: LiveClock,
        public readonly admin: AdminClient | null,
    ) {}

    /**
     * Launches a live client against a running server and logs it in.
     *
     * The admin channel, when there is one, is opened first so the account can be created before the client
     * tries to log in as it; a brand-new account's character-design screen would otherwise sit over the game
     * view. Without an admin channel the account must exist already.
     */
    public static async connect(options: LiveOptions): Promise<LiveSession> {
        const host = options.host ?? '127.0.0.1';
        const log = options.log ?? (() => undefined);
        const username = options.username ?? sessionUsername();
        const password = options.password ?? username;

        const admin = options.adminPort !== undefined ? await AdminClient.connect(options.adminPort, host) : null;
        try {
            await LiveSession.ensureAccount(admin, username, options.username !== undefined, log);
        } catch (error) {
            admin?.close();
            throw error;
        }

        // The running server serves the cache it built; the client starts from that when it exists, and from the
        // source otherwise, in which case the update server brings it up to date.
        const built = resolve('.cache', 'build');
        const cacheDir = ensureClientCache(
            existsSync(join(built, 'main_file_cache.dat2')) ? built : serverCacheDir(),
            resolve('.harness', 'client-cache'),
        );
        const configDir = mkdtempSync(join(tmpdir(), 'runejs-live-'));
        const configPath = writeClientConfig(configDir, { serverAddress: host, gamePort: options.gamePort, cacheDir, username, password });

        let client: ClientProcess | null = null;
        try {
            client = await ClientProcess.launch({ configPath, realtime: true, log: options.log });
            await LiveSession.waitFor(client, status => status.gameStatus === LOGIN_SCREEN, STARTUP_TIMEOUT_MS, 'reach the login screen');
            await client.call('login');
            await LiveSession.waitFor(client, status => status.inGame, LOGIN_TIMEOUT_MS, 'enter the game');
        } catch (error) {
            admin?.close();
            await client?.close();
            throw error;
        }

        const time = new LiveClock(client);
        await time.advance(1);
        return new LiveSession(client, username, new PlayerChannel(client), time, admin);
    }

    public async disconnect(): Promise<void> {
        this.admin?.close();
        await this.client.close();
    }

    /**
     * Creates the account through the admin channel when there is one. A server built before the channel learned
     * `ensure_account` answers "Unknown op"; a named account is then taken to exist, as it must without any admin
     * channel at all, and only a nameless connect is refused.
     */
    private static async ensureAccount(
        admin: AdminClient | null,
        username: string,
        named: boolean,
        log: (line: string) => void,
    ): Promise<void> {
        const cannotCreate = admin ? "the server's admin channel predates ensure_account" : 'the server has no admin channel';
        const refuseNameless = () =>
            new Error(`live_connect needs a username that already exists on the server: ${cannotCreate}, so none can be created.`);

        if (!admin) {
            if (!named) {
                throw refuseNameless();
            }
            return;
        }

        try {
            const account = await admin.ensureAccount(username);
            log(`Live account ${username}${account.created ? ' created' : ''}.`);
        } catch (error) {
            if (!/Unknown op/.test((error as Error).message)) {
                throw error;
            }
            if (!named) {
                throw refuseNameless();
            }
            log(`Account ${username} is taken to exist: ${cannotCreate}.`);
        }
    }

    private static async waitFor(
        client: ClientProcess,
        done: (status: LiveStatus) => boolean,
        timeoutMs: number,
        what: string,
    ): Promise<void> {
        const deadline = Date.now() + timeoutMs;
        let status: LiveStatus | null = null;
        while (Date.now() < deadline) {
            status = await client.call<LiveStatus>('status');
            if (done(status)) {
                return;
            }
            if (status.gameStatus >= 1000) {
                throw new Error(`The client failed: ${status.error ?? 'unknown error'}.`);
            }
            await sleep(POLL_MS);
        }
        throw new Error(`The live client did not ${what} within ${timeoutMs} ms; last status ${JSON.stringify(status)}.`);
    }
}
