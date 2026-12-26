import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { connect } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { ByteBuffer, logger } from '@runejs/common';
import { portOf } from '../../harness/util/ports';
import { LoginResponseCode, decodeLogin, launchLoginServer } from './login-server';
import { RELEASE_MARKER, readReleaseId, releaseRefused } from './release-id';

/**
 * A login block as the 435 client writes it (RS435LoginProtocol): with RSA's exponent 1 the "encrypted" part is the
 * plaintext, so the tests write exactly the bytes a client would before applyRSA.
 */
const RSA = { modulus: (1n << 1024n) - 1n, exponent: 1n };

const nameToLong = (name: string): bigint => {
    let value = 0n;
    for (const char of name.toLowerCase()) {
        value *= 37n;
        if (char >= 'a' && char <= 'z') value += BigInt(char.charCodeAt(0) - 96);
        else if (char >= '0' && char <= '9') value += BigInt(char.charCodeAt(0) - 21);
    }
    return value;
};

const loginBytes = (options: { password: string; tail?: number[]; serverKey?: bigint }): Buffer => {
    const serverKey = Buffer.alloc(8);
    serverKey.writeBigInt64BE(options.serverKey ?? 12345n);
    const secret = Buffer.concat([
        Buffer.from([10]),
        Buffer.from([0, 0, 0, 1, 0, 0, 0, 2]), // client keys
        serverKey,
        Buffer.from([0, 0, 0, 7]), // uid
        (() => {
            const name = Buffer.alloc(8);
            name.writeBigInt64BE(nameToLong('harness'));
            return name;
        })(),
        Buffer.from(options.password, 'latin1'),
        Buffer.from([0]),
        Buffer.from(options.tail ?? []),
    ]);
    const clear = Buffer.alloc(1 + 1 + 4 + 1 + 13 * 4 + 1);
    clear[0] = 16;
    clear[1] = 40 + 13 * 4 + 1 + secret.length;
    clear.writeInt32BE(435, 2);
    clear[6] = 0; // high detail
    clear[clear.length - 1] = secret.length;
    return Buffer.concat([clear, secret]);
};
const loginBlock = (options: { password: string; tail?: number[] }): ByteBuffer => new ByteBuffer(loginBytes(options));

const releaseTail = (releaseId: number): number[] => {
    const id = Buffer.alloc(4);
    id.writeInt32BE(releaseId);
    return [RELEASE_MARKER, ...id];
};

describe('the login block', () => {
    it("reads the name, the password and a release client's id after it", () => {
        const login = decodeLogin(loginBlock({ password: 'hunter2', tail: releaseTail(26121801) }), RSA);
        expect(login).toMatchObject({
            username: 'harness',
            password: 'hunter2',
            clientKeys: [1, 2],
            serverKey: 12345n,
            gameClientId: 7,
            lowDetail: false,
            releaseId: 26121801,
        });
    });

    it('takes a block with no release id as release 0, as from every client before release ids', () => {
        expect(decodeLogin(loginBlock({ password: 'hunter2' }), RSA).releaseId).toBe(0);
    });

    it('takes anything but the marker after the password as release 0', () => {
        expect(decodeLogin(loginBlock({ password: 'hunter2', tail: [0x51, 1, 2, 3, 4] }), RSA).releaseId).toBe(0);
        // A marker with too few bytes after it is no release id either
        expect(readReleaseId(new ByteBuffer(Buffer.from([RELEASE_MARKER, 1, 2])))).toBe(0);
    });
});

describe('the release check', () => {
    it('lets every client in with no minimum set', () => {
        expect(releaseRefused({}, 0)).toBeNull();
        expect(releaseRefused({ minimumClientRelease: 0 }, 0)).toBeNull();
    });

    it('turns away a client older than the minimum, or one that sends no id, saying which', () => {
        expect(releaseRefused({ minimumClientRelease: 26121801 }, 26121801)).toBeNull();
        expect(releaseRefused({ minimumClientRelease: 26121801 }, 26121901)).toBeNull();
        expect(releaseRefused({ minimumClientRelease: 26121801 }, 26121702)).toBe(
            'its client is release 26121702, and this server needs 26121801 or later',
        );
        expect(releaseRefused({ minimumClientRelease: 26121801 }, 0)).toBe(
            'its client sends no release id, and this server needs release 26121801 or later',
        );
    });
});

describe('the login server', () => {
    const PASSWORD = 'correct horse battery';

    /** One login over a real socket: the handshake, then the block; the first byte of the reply, and every line logged. */
    const login = async (minimumClientRelease: number | undefined, tail?: number[], playerSavePath?: string) => {
        const checkCredentials = playerSavePath !== undefined;
        const config = {
            rsaMod: RSA.modulus.toString(),
            rsaExp: '1',
            checkCredentials,
            playerSavePath: playerSavePath ?? '',
            minimumClientRelease,
        };
        const server = launchLoginServer({ host: '127.0.0.1', port: 0, config: () => config });
        const logged: string[] = [];
        const spies = (['info', 'warn', 'error'] as const).map(level =>
            jest.spyOn(logger, level).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' '))),
        );
        try {
            const port = await portOf(server);
            const code = await new Promise<number>((resolve, reject) => {
                const socket = connect(port, '127.0.0.1');
                let handshaken = false;
                socket.on('data', data => {
                    if (!handshaken) {
                        handshaken = true;
                        socket.write(loginBytes({ password: PASSWORD, tail, serverKey: data.readBigInt64BE(1) }));
                    } else {
                        resolve(data[0]);
                        socket.destroy();
                    }
                });
                socket.on('error', reject);
                socket.write(Buffer.from([14 /* the name hash */]));
            });
            return { code, logged };
        } finally {
            spies.forEach(spy => spy.mockRestore());
            await new Promise<void>(done => server.close(() => done()));
        }
    };

    it('lets a marked client at the minimum in, and logs its release but never the password', async () => {
        const { code, logged } = await login(26121801, releaseTail(26121801));
        expect(code).toBe(LoginResponseCode.SUCCESS);
        expect(logged).toContain('Login request: harness (release 26121801)');
        expect(logged.filter(line => line.includes(PASSWORD))).toEqual([]);
    });

    it('answers "updated" (6) to an older release or a client with no id, before any game session', async () => {
        const older = await login(26121801, releaseTail(26121702));
        expect(older.code).toBe(LoginResponseCode.GAME_UPDATED);
        const unmarked = await login(26121801);
        expect(unmarked.code).toBe(LoginResponseCode.GAME_UPDATED);
        expect(unmarked.logged).toContain(
            'harness was turned away at login: its client sends no release id, and this server needs release 26121801 or later',
        );
        expect([...older.logged, ...unmarked.logged].filter(line => line.includes(PASSWORD))).toEqual([]);
    });

    it('lets marked and unmarked clients both in with no minimum', async () => {
        expect((await login(undefined)).code).toBe(LoginResponseCode.SUCCESS);
        expect((await login(undefined, releaseTail(26121801))).code).toBe(LoginResponseCode.SUCCESS);
    });

    it.each([
        ['half a file', '{ "username": "harness", "passw'],
        ['an empty one', ''],
        ['nothing in it', 'null'],
    ])('lets nobody in, with whatever password, where the save cannot be read: %s', async (_, content) => {
        const saves = mkdtempSync(join(tmpdir(), 'login-'));
        try {
            // Whoever has no save is new, and comes in
            expect((await login(undefined, undefined, saves)).code).toBe(LoginResponseCode.SUCCESS);
            const file = join(saves, 'harness.json');
            writeFileSync(file, content);
            const { code, logged } = await login(undefined, undefined, saves);
            expect(code).toBe(LoginResponseCode.PROFILE_UNREADABLE);
            expect(logged.some(line => line.includes('THE SAVE OF harness CANNOT BE READ'))).toBe(true);
            expect(readFileSync(file, 'utf8')).toBe(content);
        } finally {
            rmSync(saves, { recursive: true, force: true });
        }
    });
});
