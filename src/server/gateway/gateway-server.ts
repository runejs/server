import type { Socket } from 'net';
import { createConnection } from 'net';

import { logger } from '@runejs/common';
import { ByteBuffer } from '@runejs/common';
import { SocketServer } from '@runejs/common/net';
import { LoginResponseCode } from '@server/login/login-server';

import { Isaac } from '@engine/net/isaac';
import { activeWorld } from '@engine/world';
import { Player } from '@engine/world/actor/player/player';
import { loadPlayerSave, playerExists } from '@engine/world/actor/player/player-data';
import { serverConfig } from '@server/game/game-server';
import { GameServerConnection } from '@server/game/game-server-connection';
import { mayCreateAccount } from './account-gate';

export type ServerType = 'game_server' | 'login_server' | 'update_server';

/** The login type of a client reconnecting after its connection dropped. */
const RECONNECTION = 18;
/** The reply that tells a reconnecting client to carry on where it was (the login server's codes stop at 10). */
const RECONNECTED = 15;

export class GatewayServer extends SocketServer {
    private serverType: ServerType;
    private gameServerConnection: GameServerConnection;
    private loginServerSocket: Socket;
    private updateServerSocket: Socket;
    /** The reference-table CRC of every archive in the client's cache, from its login block. */
    private clientCacheCrcs: number[] | null = null;
    private serverKey: bigint;
    /** 16 for a new login, 18 for a client reconnecting after its connection dropped. */
    private loginType: number | null = null;

    public constructor(private readonly clientSocket: Socket) {
        super(clientSocket);
    }

    public initialHandshake(buffer: ByteBuffer): boolean {
        if (this.serverType) {
            this.decodeMessage(buffer);
            return true;
        }

        // First communication from the game client to the server gateway
        // Here we find out what kind of connection the client is making - game, or update server?
        // If game - they'll need to pass through the login server to authenticate first!

        const packetId = buffer.get('byte', 'u');

        if (packetId === 15) {
            this.serverType = 'update_server';
            this.updateServerSocket = createConnection({
                host: serverConfig.updateServerHost,
                port: serverConfig.updateServerPort,
            });
            this.updateServerSocket.on('data', data => this.clientSocket.write(data));
            this.updateServerSocket.on('end', () => {
                logger.info(`Update server connection closed.`);
            });
            this.updateServerSocket.on('error', () => {
                logger.error(`Update server error.`);
            });
            this.updateServerSocket.setNoDelay(true);
            this.updateServerSocket.setKeepAlive(true);
            this.updateServerSocket.setTimeout(30000);
        } else if (packetId === 14) {
            this.serverType = 'login_server';
            this.loginServerSocket = createConnection({
                host: serverConfig.loginServerHost,
                port: serverConfig.loginServerPort,
            });
            this.loginServerSocket.on('data', data => {
                this.parseLoginServerResponse(new ByteBuffer(data));
            });
            this.loginServerSocket.on('end', () => {
                logger.error(`Login server error.`);
            });
            this.loginServerSocket.setNoDelay(true);
            this.loginServerSocket.setKeepAlive(true);
            this.loginServerSocket.setTimeout(30000);
        } else {
            logger.error(`Invalid initial client handshake packet id.`);
            return false;
        }

        const data = buffer.getSlice(1, buffer.length);
        const socket = this.serverType === 'login_server' ? this.loginServerSocket : this.updateServerSocket;
        socket.write(data);

        return true;
    }

    public decodeMessage(buffer: ByteBuffer): void | Promise<void> {
        if (this.serverType === 'login_server') {
            // The login block opens with its type; the login server does not pass it on
            if (this.loginType === null && this.serverKey !== undefined && buffer.length > 0) {
                this.loginType = buffer[0];
            }
            this.clientCacheCrcs ??= readLoginCacheCrcs(buffer);
            this.loginServerSocket.write(buffer);
        } else if (this.serverType === 'update_server') {
            this.updateServerSocket.write(buffer);
        } else {
            this.gameServerConnection?.decodeMessage(buffer);
        }
    }

    public connectionDestroyed(): void {
        this.loginServerSocket?.destroy();
        this.updateServerSocket?.destroy();
        this.gameServerConnection?.connectionDestroyed();
    }

    private async parseLoginServerResponse(buffer: ByteBuffer): Promise<void> {
        if (!this.serverKey) {
            // Login handshake response
            const handshakeResponseCode = buffer.get('byte');

            if (handshakeResponseCode === 0) {
                this.serverKey = BigInt(buffer.get('long'));
            }
        } else {
            // Login response
            const loginResponseCode = buffer.get('byte');

            if (loginResponseCode === LoginResponseCode.SUCCESS) {
                try {
                    const clientKey1 = buffer.get('int');
                    const clientKey2 = buffer.get('int');
                    const gameClientId = buffer.get('int');
                    const username = buffer.getString();
                    const passwordHash = buffer.getString();
                    const lowDetail = buffer.get('byte') === 1;

                    const online = activeWorld.findPlayer(username);
                    if (online?.linkDead && this.loginType === RECONNECTION) {
                        // The client lost its connection in an encounter and is reconnecting: the same character
                        this.serverType = 'game_server';
                        this.resumePlayer(online, [clientKey1, clientKey2]);
                        return;
                    }
                    // A new login of someone whose character is still in the world after their client went: they get it back
                    const welcome = online?.linkDead ? await online.makeWay() : undefined;
                    if (this.clientSocket.destroyed) {
                        return;
                    }
                    if (activeWorld.playerOnline(username)) {
                        // Player is already logged in!
                        // @TODO move to login server
                        buffer = new ByteBuffer(1);
                        buffer.put(LoginResponseCode.ALREADY_LOGGED_IN);
                    } else if (!playerExists(username) && !mayCreateAccount(serverConfig, username)) {
                        // A new name on a server that only takes invited players: told nothing more than a wrong password.
                        logger.info(`${username} has no account and is not invited: login refused.`);
                        buffer = new ByteBuffer(1);
                        buffer.put(LoginResponseCode.INVALID_CREDENTIALS);
                    } else if (playerExists(username) && loadPlayerSave(username) === null) {
                        // Not a new player: they would be saved over what may still be put right by hand
                        logger.error(`THE SAVE OF ${username} CANNOT BE READ: login refused, and the file left as it is.`);
                        buffer = new ByteBuffer(1);
                        buffer.put(LoginResponseCode.PROFILE_UNREADABLE);
                    } else if (activeWorld.playerSlotsRemaining() === 0) {
                        logger.warn(`The world is full: ${username} was turned away.`);
                        buffer = new ByteBuffer(1);
                        buffer.put(LoginResponseCode.WORLD_FULL);
                    } else {
                        this.serverType = 'game_server';
                        const player = await this.createPlayer(
                            [clientKey1, clientKey2],
                            gameClientId,
                            username,
                            passwordHash,
                            lowDetail ? 'low' : 'high',
                        );
                        welcome?.(player);
                        return;
                    }
                } catch (e) {
                    // Closed whether or not the player got as far as the world; one who did is logged out by it
                    logger.error(e);
                    this.clientSocket.destroy();
                    return;
                }
            }
        }

        // Write the login server response back to the game client
        this.clientSocket.write(buffer);
    }

    /**
     * Hands a link-dead player's character to the reconnecting client. The reply is the game's "reconnected" code,
     * after which the client resumes with everything it had, and the game writes to it as before.
     */
    private resumePlayer(player: Player, clientKeys: [number, number]): void {
        const [inCipher, outCipher] = this.ciphers(clientKeys);
        player.reattach(this.clientSocket, inCipher, outCipher);
        this.gameServerConnection = new GameServerConnection(this.clientSocket, player);
        const reply = new ByteBuffer(1);
        reply.put(RECONNECTED, 'byte');
        this.clientSocket.write(reply);
    }

    private ciphers(clientKeys: [number, number]): [Isaac, Isaac] {
        const sessionKey: number[] = [
            Number(clientKeys[0]),
            Number(clientKeys[1]),
            Number(this.serverKey >> BigInt(32)),
            Number(this.serverKey),
        ];
        const inCipher = new Isaac(sessionKey);
        for (let i = 0; i < 4; i++) {
            sessionKey[i] += 50;
        }
        return [inCipher, new Isaac(sessionKey)];
    }

    private async createPlayer(
        clientKeys: [number, number],
        gameClientId: number,
        username: string,
        passwordHash: string,
        detail: 'high' | 'low',
    ): Promise<Player> {
        const [inCipher, outCipher] = this.ciphers(clientKeys);

        const player = new Player(this.clientSocket, inCipher, outCipher, gameClientId, username, passwordHash, detail === 'low');
        if (this.clientCacheCrcs) {
            player.metadata.clientCacheCrcs = this.clientCacheCrcs;
        }

        this.gameServerConnection = new GameServerConnection(this.clientSocket, player);

        activeWorld.registerPlayer(player);

        const outputBuffer = new ByteBuffer(6);

        outputBuffer.put(LoginResponseCode.SUCCESS, 'byte');
        outputBuffer.put(player.rights.valueOf(), 'byte');
        outputBuffer.put(0, 'byte'); // account flagged
        outputBuffer.put(player.worldIndex + 1, 'short');
        outputBuffer.put(0, 'byte'); // membership status (for friends list count)
        this.clientSocket.write(outputBuffer);

        try {
            await player.init();
        } catch (error) {
            // Halfway in: logged out if they got that far, and in any case not left holding a slot and their name
            player.logout();
            activeWorld.deregisterPlayer(player);
            throw error;
        }
        return player;
    }
}

/** Login types the 435 client sends: 16 a new login, 18 a reconnect. */
const LOGIN_TYPES = [16, 18];
const ARCHIVE_COUNT = 13;

/**
 * The 13 archive CRCs a 435 login block carries before its RSA part: login type, block size, revision (int), low
 * detail (byte), then one int per archive, the CRC of the reference table the client holds. Null when the buffer is
 * not the start of a login block.
 */
export const readLoginCacheCrcs = (buffer: ByteBuffer): number[] | null => {
    const start = 1 + 1 + 4 + 1;
    if (buffer.length < start + ARCHIVE_COUNT * 4 || !LOGIN_TYPES.includes(buffer[0])) {
        return null;
    }
    const view = Buffer.from(buffer);
    return Array.from({ length: ARCHIVE_COUNT }, (_, archive) => view.readInt32BE(start + archive * 4));
};
