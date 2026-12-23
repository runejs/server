import { type ChildProcess, spawn } from 'child_process';
import { readdirSync } from 'fs';
import { type Socket, createConnection } from 'net';
import { join, resolve } from 'path';
import { createInterface } from 'readline';
import { dieWithParent } from '../server/harness-world';

/**
 * Where the 435 client checkout lives. Defaults to a sibling of the server checkout.
 */
export const clientDirectory = (): string => process.env.RUNEJS_CLIENT_DIR || resolve('..', 'refactored-client-435');

/**
 * Finds the client jar built by `./gradlew jar`, or explains how to build it.
 */
export const clientJar = (): string => {
    const libs = join(clientDirectory(), 'build', 'libs');
    let jars: string[] = [];
    try {
        jars = readdirSync(libs).filter(name => /^client-435-.*\.jar$/.test(name));
    } catch {
        jars = [];
    }

    if (jars.length === 0) {
        throw new Error(`No client jar found in ${libs}. Build it with: cd ${clientDirectory()} && ./gradlew jar`);
    }

    return join(libs, jars.sort().reverse()[0]);
};

export interface ClientProcessOptions {
    configPath: string;
    /**
     * Run the client loop on its own at 20 ms, for a server that ticks by itself. Default: lockstep, the loop
     * runs only when told to.
     */
    realtime?: boolean;
    /**
     * Where the client's stdout and stderr go. Defaults to being discarded.
     */
    log?: (line: string) => void;
    /**
     * A WAV file the client plays its music into (its real MIDI player on Java's software synthesizer), instead of
     * having no music player at all, as a headless client otherwise has.
     */
    musicRecording?: string;
    /** The game's soundbank (an SF2 file) for the client's synthesizer to play the music with. */
    soundbank?: string;
}

/** How long a client that records its music gets to close the file. */
const RECORDING_GRACE_MS = 2000;

export class ClientProtocolError extends Error {}

/**
 * One headless client process and the socket that drives it.
 *
 * Every call is one JSON line out and one JSON line back, answered in order on the client's game thread.
 */
export class ClientProcess {
    private readonly pending: Array<{ resolve: (value: any) => void; reject: (error: Error) => void }> = [];
    private closed = false;
    private lost = false;

    private constructor(
        private readonly child: ChildProcess,
        private readonly socket: Socket,
        /** Whether it has a file to finish as it quits. */
        private readonly finishes: boolean,
    ) {
        createInterface({ input: socket }).on('line', line => this.receive(line));
        socket.on('close', () => this.failPending(new Error('The client connection closed.')));
        child.on('exit', () => {
            this.closed = true;
        });
    }

    public static async launch(options: ClientProcessOptions): Promise<ClientProcess> {
        const jar = clientJar();
        const child = spawn(
            'java',
            [
                // Quick code only: Java's optimising compiler takes five seconds of processor time for each client, and most are
                // gone before it pays. A long scene is no slower without it
                '-XX:TieredStopAtLevel=1',
                '-XX:+UseSerialGC',
                '-Djava.awt.headless=true',
                `-Drunejs.client.config=${options.configPath}`,
                // The music recorder opens the software synthesizer as a stream, through an interface Java keeps private
                '--add-exports=java.desktop/com.sun.media.sound=ALL-UNNAMED',
                ...(options.musicRecording ? [`-Drunejs.music.record=${resolve(options.musicRecording)}`] : []),
                ...(options.soundbank ? [`-Drunejs.music.soundbank=${resolve(options.soundbank)}`] : []),
                '-cp',
                jar,
                'org.runejs.harness.HarnessMain',
                '0',
                ...(options.realtime ? ['--realtime'] : []),
            ],
            { cwd: clientDirectory(), stdio: ['ignore', 'pipe', 'pipe'] },
        );

        dieWithParent(child);

        const log = options.log ?? (() => undefined);
        createInterface({ input: child.stderr! }).on('line', log);

        const port = await new Promise<number>((resolve, reject) => {
            const stdout = createInterface({ input: child.stdout! });
            stdout.on('line', line => {
                const match = /^HARNESS_PORT=(\d+)$/.exec(line);
                if (match) {
                    resolve(Number(match[1]));
                } else {
                    log(line);
                }
            });
            child.on('exit', code => reject(new Error(`The client exited with code ${code} before it started listening.`)));
            child.on('error', reject);
        });

        const socket = createConnection({ host: '127.0.0.1', port });
        socket.setNoDelay(true);
        await new Promise<void>((resolve, reject) => {
            socket.once('connect', resolve);
            socket.once('error', reject);
        });

        return new ClientProcess(child, socket, options.musicRecording !== undefined);
    }

    /**
     * Sends one operation and resolves with its answer. Rejects if the client answered with an error.
     */
    public call<T = any>(op: string, params: Record<string, unknown> = {}): Promise<T> {
        if (this.closed || this.lost) {
            return Promise.reject(new Error('The client process has exited.'));
        }

        return new Promise<T>((resolve, reject) => {
            this.pending.push({ resolve, reject });
            this.socket.write(`${JSON.stringify({ op, ...params })}\n`);
        });
    }

    /**
     * Ends the client's part in the game as real ones end: `killed`, its process gone and its socket cut by the
     * system; or `frozen`, the process stopped with its connection open and nothing more said, as when a network cable
     * is pulled. It answers no call after either.
     */
    public lose(how: 'killed' | 'frozen'): void {
        this.child.kill(how === 'killed' ? 'SIGKILL' : 'SIGSTOP');
        this.lost = true;
        this.failPending(new Error(`The client was ${how}.`));
    }

    public async close(): Promise<void> {
        if (this.lost) {
            // It cannot quit: a frozen process takes no signal but this one
            this.child.kill('SIGKILL');
            this.closed = true;
            return;
        }
        if (this.closed) {
            return;
        }

        try {
            await this.call('quit');
        } catch {
            // The process may already be gone; killing it below covers that.
        }

        await new Promise<void>(resolve => {
            if (this.child.exitCode !== null) {
                resolve();
                return;
            }
            // It has answered and has nothing left to do, but lingers for seconds closing its threads. Only one that
            // records its music has a file to finish
            const timer = setTimeout(() => this.child.kill('SIGKILL'), this.finishes ? RECORDING_GRACE_MS : 0);
            this.child.once('exit', () => {
                clearTimeout(timer);
                resolve();
            });
        });

        this.socket.destroy();
        this.closed = true;
    }

    private receive(line: string): void {
        const next = this.pending.shift();
        if (!next) {
            return;
        }

        let parsed: any;
        try {
            parsed = JSON.parse(line);
        } catch (error) {
            next.reject(new ClientProtocolError(`Unparseable reply from the client: ${line}`));
            return;
        }

        if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error && Object.keys(parsed).length === 1) {
            next.reject(new ClientProtocolError(parsed.error));
        } else {
            next.resolve(parsed);
        }
    }

    private failPending(error: Error): void {
        while (this.pending.length > 0) {
            this.pending.shift()!.reject(error);
        }
    }
}
