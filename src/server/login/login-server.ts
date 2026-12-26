import type { Server, Socket } from 'net';
import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ByteBuffer, logger } from '@runejs/common';
import { SocketServer, parseServerConfig } from '@runejs/common/net';
import { type ReleaseCheck, readReleaseId, releaseRefused } from './release-id';

/**
 * The login server: the 435 login block's RSA part decoded, the credentials checked against the player's save, and
 * the client's release id (docs/CLIENT-RELEASES.md) checked against the server's minimumClientRelease. Ported from
 * @runejs/login-server 2.1.0, which stops reading at the password and logged it in plain text; this one never logs a
 * password.
 */

/** Codes for a login attempt, sent back to the game client. */
export enum LoginResponseCode {
    SUCCESS = 2,
    INVALID_CREDENTIALS = 3,
    ACCOUNT_DISABLED = 4,
    ALREADY_LOGGED_IN = 5,
    GAME_UPDATED = 6,
    WORLD_FULL = 7,
    LOGIN_SERVER_OFFLINE = 8,
    LOGIN_LIMIT_EXCEEDED = 9,
    BAD_SESSION_ID = 10,
    /** "Error loading your profile.", the client says. */
    PROFILE_UNREADABLE = 24,
}

/** What the login server reads from the server config, at every login (so a change takes effect at the next). */
export interface LoginServerConfig extends ReleaseCheck {
    rsaMod: string;
    rsaExp: string;
    checkCredentials?: boolean;
    playerSavePath: string;
}

const REVISION = 435;
/** The RSA block's first byte. */
const RSA_BLOCK_ID = 10;
/** The scrypt hash's hex length in a save's passwordHash; the salt follows it. */
const HASH_HEX_LENGTH = 64;

/** What the login block holds that the login server acts on. Exported for the tests. */
export interface DecodedLogin {
    clientKeys: [number, number];
    serverKey: bigint;
    gameClientId: number;
    username: string;
    password: string;
    lowDetail: boolean;
    releaseId: number;
}

/** Modular exponentiation over BigInts without ever holding base^exponent. */
const modPow = (base: bigint, exponent: bigint, modulus: bigint): bigint => {
    if (modulus === 1n) {
        return 0n;
    }
    let result = 1n;
    let nextBase = base % modulus;
    let nextExponent = exponent;
    while (nextExponent > 0n) {
        if (nextExponent % 2n === 1n) {
            result = (result * nextBase) % modulus;
        }
        nextExponent >>= 1n;
        nextBase = (nextBase * nextBase) % modulus;
    }
    return result;
};

const longToName = (value: bigint): string => {
    const VALID = '_abcdefghijklmnopqrstuvwxyz0123456789';
    let name = '';
    let remaining = value;
    while (remaining !== 0n) {
        name = VALID[Number(remaining % 37n)] + name;
        remaining /= 37n;
    }
    return name;
};

/**
 * Decodes a login block (after its handshake): the type, sizes, revision and cache CRCs in the clear, then the RSA
 * part: keys, uid, name, password and, from a release client, the release id after it.
 */
export const decodeLogin = (buffer: ByteBuffer, rsa: { modulus: bigint; exponent: bigint }): DecodedLogin => {
    const loginType = buffer.get('byte', 'u');
    if (loginType !== 16 && loginType !== 18) {
        throw new Error(`Invalid login type ${loginType}`);
    }
    const loginSize = buffer.get('byte', 'u') - (36 + 1 + 1 + 2);
    if (loginSize <= 0) {
        throw new Error(`Invalid login packet length ${loginSize}`);
    }
    const revision = buffer.get('int');
    if (revision !== REVISION) {
        throw new Error(`Invalid game version ${revision}`);
    }
    const lowDetail = buffer.get('byte') === 1;
    for (let i = 0; i < 13; i++) {
        buffer.get('int'); // the cache's archive CRCs
    }
    const rsaSize = buffer.get('byte', 'u');
    const encrypted = Buffer.alloc(rsaSize);
    buffer.copy(encrypted, 0, buffer.readerIndex);
    const hex = modPow(BigInt(`0x${encrypted.toString('hex')}`), rsa.exponent, rsa.modulus).toString(16);
    const block = new ByteBuffer(Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex'));

    const blockId = block.get('byte');
    if (blockId !== RSA_BLOCK_ID) {
        throw new Error(`Invalid block id ${blockId}`);
    }
    const clientKeys: [number, number] = [block.get('int'), block.get('int')];
    const serverKey = BigInt(block.get('long'));
    const gameClientId = block.get('int');
    const username = longToName(BigInt(block.get('long')));
    const password = block.getString();
    return { clientKeys, serverKey, gameClientId, username, password, lowDetail, releaseId: readReleaseId(block) };
};

/**
 * The hash in an account's save: null where the save has none, undefined where there is no account. Throws where there is a save that cannot be read: that is
 * nobody's new account, to be had with any password.
 */
const loadPasswordHash = (saveDir: string, username: string): string | null | undefined => {
    const path = join(saveDir, `${username.toLowerCase()}.json`);
    if (!existsSync(path)) {
        return undefined;
    }
    return JSON.parse(readFileSync(path, 'utf8')).passwordHash ?? null;
};

/** -1 when the credentials are good (or not checked), else the response code. */
const checkCredentials = (config: LoginServerConfig, inputUsername: string, inputPassword: string): number => {
    if (!config.checkCredentials) {
        return -1;
    }
    const username = inputUsername?.trim().toLowerCase();
    const password = inputPassword?.trim();
    if (!username || !password) {
        return LoginResponseCode.INVALID_CREDENTIALS;
    }
    let hash: string | null | undefined;
    try {
        hash = loadPasswordHash(config.playerSavePath, username);
    } catch (error) {
        logger.error(`THE SAVE OF ${username} CANNOT BE READ, and nobody comes in by that name until it can: ${error}`);
        return LoginResponseCode.PROFILE_UNREADABLE;
    }
    if (hash) {
        if (hash.slice(0, HASH_HEX_LENGTH) !== scryptSync(password, hash.slice(HASH_HEX_LENGTH), 32).toString('hex')) {
            return LoginResponseCode.INVALID_CREDENTIALS;
        }
    } else if (hash === null) {
        logger.warn(`User ${username} has no password hash saved - their password will now be saved.`);
    }
    return -1;
};

class LoginServerConnection extends SocketServer {
    private serverKey = 0n;

    public constructor(
        socket: Socket,
        private readonly config: () => LoginServerConfig,
    ) {
        super(socket);
    }

    public initialHandshake(buffer: ByteBuffer): boolean {
        buffer.get('byte', 'u'); // the name hash
        this.serverKey = BigInt(Math.floor(Math.random() * 999999));
        const reply = new ByteBuffer(9);
        reply.put(0, 'byte');
        reply.put(this.serverKey, 'long');
        this.socket.write(reply);
        return true;
    }

    public decodeMessage(buffer: ByteBuffer): void {
        const config = this.config();
        const login = decodeLogin(buffer, { modulus: BigInt(config.rsaMod), exponent: BigInt(config.rsaExp) });
        if (login.serverKey !== this.serverKey) {
            throw new Error(`Server key mismatch - ${this.serverKey} !== ${login.serverKey}`);
        }
        logger.info(`Login request: ${login.username} (release ${login.releaseId || 'none'})`);
        const refused = releaseRefused(config, login.releaseId);
        if (refused) {
            logger.info(`${login.username} was turned away at login: ${refused}`);
            this.sendResponse(LoginResponseCode.GAME_UPDATED);
            return;
        }
        const code = checkCredentials(config, login.username, login.password);
        if (code !== -1) {
            logger.info(`${login.username} attempted to login but received error code ${code}.`);
            this.sendResponse(code);
            return;
        }
        this.sendLogin(login);
    }

    public connectionDestroyed(): void {}

    /** Tells the game server the login succeeded: the keys, the name, the password only as a salted hash. */
    private sendLogin(login: DecodedLogin): void {
        const reply = new ByteBuffer(400);
        reply.put(LoginResponseCode.SUCCESS);
        reply.put(login.clientKeys[0], 'int');
        reply.put(login.clientKeys[1], 'int');
        reply.put(login.gameClientId, 'int');
        reply.putString(login.username);
        const salt = randomBytes(16).toString('hex');
        reply.putString(scryptSync(login.password, salt, 32).toString('hex') + salt);
        reply.put(login.lowDetail ? 1 : 0);
        this.socket.write(reply.getSlice(0, reply.writerIndex));
    }

    private sendResponse(code: number): void {
        const reply = new ByteBuffer(1);
        reply.put(code, 'byte');
        this.socket.write(reply);
    }
}

/**
 * Starts the login server on `host`:`port`. `config` is read at every login: the login process passes the config
 * file it parsed; the harness, which runs it in-process, passes the game's live config, so a scene may change the
 * minimum release after it starts.
 */
export const launchLoginServer = (options: { host: string; port: number; config: () => LoginServerConfig }): Server =>
    SocketServer.launch('Login Server', options.host, options.port, socket => new LoginServerConnection(socket, options.config));

/** The login process: the server config file read once, as the other processes read it. */
export const launchLoginServerFromConfigFile = (configDir?: string): Server => {
    const config = parseServerConfig({ configDir }) as unknown as LoginServerConfig & { loginServerHost: string; loginServerPort: number };
    return launchLoginServer({ host: config.loginServerHost, port: config.loginServerPort, config: () => config });
};
