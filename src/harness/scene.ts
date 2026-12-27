import { once } from 'events';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';
import type { ModsConfig } from '@engine/mods/sources';
import { worldClock } from '@plugins/world/world-clock.plugin';

import type { Player } from '@engine/world/actor/player/player';
import type { Direction } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

import { ensureClientCache, serverCacheDir } from './client/client-cache';
import { writeClientConfig } from './client/client-config';
import { ClientProcess } from './client/client-process';
import { PlayerChannel } from './player';
import { type PlayerPlacement, writePlacedSave } from './save';
import { type HarnessWorld, bootHarnessWorld } from './server/harness-world';
import { type ClientLink, Lockstep } from './time';
import { type PlayerTruth, playerTruth } from './truth';
import { tellMisfits, watchMisfits } from './util/misfits';
import { tellServerErrors, watchServerErrors } from './util/server-errors';
import { tellWidgetFaults, watchWidgets } from './util/widget-faults';
import { tellWindowFaults, watchWindows } from './util/window-faults';

export interface SceneOptions {
    seed: number;
    /** The clients' `dialogueKeys` setting; their default when left out. */
    dialogueKeys?: boolean;
    /**
     * The hour of the game day the scene starts at, 0 to 24. Defaults to whatever the world's clock says.
     */
    hour?: number;
    /**
     * Receives every line of output from the servers and the client. Defaults to being discarded.
     */
    log?: (line: string) => void;
    /**
     * A data directory to boot from instead of the checkout's, for a scene that changes items. See
     * `HarnessWorldOptions.dataDir`.
     */
    dataDir?: string;
    /**
     * Where this scene's cache is built. Defaults to the shared `.harness/build`.
     */
    builtCacheDir?: string;
    /** A folder of mods the scene's server loads (its config's `modsDir`); see `HarnessWorldOptions.modsDir`. */
    modsDir?: string;
    /** The mods that load and where from (its config's `mods`); see `HarnessWorldOptions.mods`. */
    mods?: ModsConfig;
    /** Where git mods are fetched to (its config's `modsCacheDir`). */
    modsCacheDir?: string;
    /**
     * The SF2 the server serves as cache archive 13 (its config's `soundbankPath`). Use with a `builtCacheDir` of the
     * scene's own.
     */
    soundbankPath?: string;
    /**
     * The format the server builds the sequences' group in (its config's `sequenceFormat`): 'newer' needs a client
     * whose release reads it (feature bit 2), and a `builtCacheDir` of the scene's own.
     */
    sequenceFormat?: '435' | 'newer';
    /**
     * Which cache the client starts with. `built` (the default) copies the cache the server built, so the client
     * downloads nothing. `source` gives it the unbuilt source cache, so it has to notice the rebuilt item group
     * through the update server and download it, the way a player's client would after a change.
     */
    clientCache?: 'built' | 'source';
    /**
     * Has the first client present itself as a release with this id (YYMMDDNN) and download link, as a release jar
     * built with them would (docs/CLIENT-RELEASES.md). Needs a client with the harness op `release`. Unset: the
     * harness's development client, which sends no release id.
     */
    clientRelease?: { id: number; downloadUrl?: string };
    /**
     * Folders of data/config/npc-spawns the world leaves out: the world's spawn import's unless given (harness-world's
     * DEFAULT_LEFT_OUT_NPC_SPAWNS). [] spawns everything, as the server does.
     */
    leaveOutNpcSpawns?: string[];
    /**
     * Folders of data/config/item-spawns the world leaves out: the world's item import's unless given (harness-world's
     * DEFAULT_LEFT_OUT_ITEM_SPAWNS). [] spawns everything, as the server does.
     */
    leaveOutItemSpawns?: string[];
    /**
     * A WAV file for the first player's client to play its music into: the client starts its real MIDI player on
     * Java's software synthesizer, headless, and records what it plays at the pace of the wall clock.
     */
    musicRecording?: string;
    /** The game's soundbank (an SF2 file) for that client to play its music with, instead of the system's. */
    soundbank?: string;
}

export type { PlayerPlacement } from './save';

export type SceneTruth = PlayerTruth;

const HARNESS_USERNAME = 'harness';
const HARNESS_PASSWORD = 'harness';
/**
 * The second player a scene may place, for exchanges between two players.
 */
const SECOND_USERNAME = 'harness2';
/**
 * Starting up and logging in are paced by I/O to the update and login servers, not by ticks, so these budgets are
 * deliberately generous: a cold client needs a few hundred steps just to check its cache against the update server.
 */
const STARTUP_STEP_BUDGET = 3000;
const STARTUP_STEPS_AT_ONCE = 50;
const LOGIN_STEP_BUDGET = 600;
const SETTLE_TICKS = 1;
const LOGIN_SCREEN = 10;
const REGION_LOADING = 25;
const FIRST_SYNC_TICK_BUDGET = 5;
/** Real time between the steps of a client that reconnects, for the login server to answer it. */
const RECONNECT_STEP_MS = 20;

interface ClientStatus {
    gameStatus: number;
    inGame: boolean;
    loops: number;
    error: string | null;
    /** The login screen's three message lines. */
    loginMessage?: string[];
}

/**
 * The Director: sets the stage before the scenario, checks the ground truth after it, and is closed in between.
 *
 * Everything here is privileged and server-side. Once `begin()` returns, the only thing an agent should hold is
 * the `player` and `time` it handed back.
 */
export class Scene {
    private placement: PlayerPlacement = {};
    private client: ClientProcess | null = null;
    private secondPlacement: PlayerPlacement | null = null;
    private secondClient: ClientProcess | null = null;
    private begun = false;
    private lockstep: Lockstep | null = null;

    /**
     * The scene's world and servers, until it is destroyed. A test file keeps its scenes alive in its hooks'
     * closures until the file ends, so a destroyed scene must let go of its world.
     */
    private get harness(): HarnessWorld {
        if (!this.harnessWorld) {
            throw new Error('This scene has been destroyed.');
        }
        return this.harnessWorld;
    }

    private constructor(
        private harnessWorld: HarnessWorld | null,
        private readonly options: SceneOptions,
    ) {}

    public static async create(options: SceneOptions): Promise<Scene> {
        // From before the world is there: a plugin that cannot be loaded is told of only then
        watchServerErrors();
        const harness = await bootHarnessWorld({
            seed: options.seed,
            leaveOutNpcSpawns: options.leaveOutNpcSpawns,
            leaveOutItemSpawns: options.leaveOutItemSpawns,
            dataDir: options.dataDir,
            builtCacheDir: options.builtCacheDir,
            modsDir: options.modsDir,
            mods: options.mods,
            modsCacheDir: options.modsCacheDir,
            soundbankPath: options.soundbankPath,
            sequenceFormat: options.sequenceFormat,
        });
        if (options.hour !== undefined) {
            worldClock.setHour(options.hour);
        }
        watchWidgets();
        watchWindows();
        watchMisfits();
        return new Scene(harness, options);
    }

    /**
     * The hour of the game day the world's clock says it is.
     */
    public get hour(): number {
        return worldClock.hour();
    }

    public get world() {
        return this.harness.world;
    }

    public get seed(): number {
        return this.options.seed;
    }

    public get username(): string {
        return HARNESS_USERNAME;
    }

    public get secondUsername(): string {
        return SECOND_USERNAME;
    }

    public async spawnNpc(
        npcKey: string | number,
        at: { x: number; y: number; level?: number },
        face: Direction = 'SOUTH',
        options: { respawn?: boolean } = {},
    ) {
        this.assertNotBegun('spawnNpc');
        return this.harness.world.spawnNpc(npcKey, new Position(at.x, at.y, at.level ?? 0), face, 0, null, options);
    }

    /**
     * Takes the world's NPCs within view of a tile out of the world, for good: for a scene that compares pictures of
     * its own NPCs there, where a passer-by wandering through one shot and not the next would tell them apart.
     * @returns how many were taken out.
     */
    public removeNpcsInView(at: { x: number; y: number; level?: number }): number {
        const centre = new Position(at.x, at.y, at.level ?? 0);
        const near = this.harness.world.npcList.filter(npc => npc?.exists && npc.position.withinViewDistance(centre));
        for (const npc of near) {
            this.harness.world.deregisterNpc(npc);
        }
        return near.length;
    }

    public spawnObject(object: {
        id: number;
        at: { x: number; y: number; level?: number };
        type?: number;
        orientation?: number;
    }): LandscapeObject {
        this.assertNotBegun('spawnObject');
        const landscapeObject = {
            objectId: object.id,
            x: object.at.x,
            y: object.at.y,
            level: object.at.level ?? 0,
            type: object.type ?? 10,
            orientation: object.orientation ?? 0,
        } as LandscapeObject;
        this.harness.world.globalInstance.spawnGameObject(landscapeObject);
        return landscapeObject;
    }

    /**
     * Where the player starts and what they have. Written as the account's save before the client logs in, so the
     * player arrives in the world already placed, as a returning player would.
     */
    public placePlayer(placement: PlayerPlacement): void {
        this.assertNotBegun('placePlayer');
        this.placement = placement;
    }

    /**
     * Places a second player, driven by a second client through `begin()`'s `second` channel: for scenes where two
     * players meet, fight or trade. Observations from the clock are the first player's; `time.advanceAll` gives both.
     */
    public placeSecondPlayer(placement: PlayerPlacement): void {
        this.assertNotBegun('placeSecondPlayer');
        this.secondPlacement = placement;
    }

    /**
     * Launches the client, logs it in, applies the player placement, and hands over the Player channel and the
     * clock. The Director is closed from here on.
     */
    public async begin(): Promise<{ player: PlayerChannel; time: Lockstep; second?: PlayerChannel }> {
        this.assertNotBegun('begin');
        this.begun = true;
        if (!this.placement.newPlayer) {
            writePlacedSave(this.harness.saveDir, HARNESS_USERNAME, this.placement);
        }
        if (this.secondPlacement && !this.secondPlacement.newPlayer) {
            writePlacedSave(this.harness.saveDir, SECOND_USERNAME, this.secondPlacement);
        }
        const cacheDir = ensureClientCache(
            this.options.clientCache === 'source' ? serverCacheDir() : this.harness.builtCacheDir,
            resolve('.harness', 'client-cache'),
        );

        this.client = await this.launchClient('client', HARNESS_USERNAME, cacheDir, this.options.musicRecording);
        const links: ClientLink[] = [
            {
                client: this.client,
                socket: () => this.serverPlayer(HARNESS_USERNAME)?.socket ?? null,
                windows: () => this.serverPlayer(HARNESS_USERNAME)?.interfaceState ?? null,
            },
        ];
        if (this.secondPlacement) {
            this.secondClient = await this.launchClient('client-2', SECOND_USERNAME, cacheDir);
            links.push({
                client: this.secondClient,
                socket: () => this.serverPlayer(SECOND_USERNAME)?.socket ?? null,
                windows: () => this.serverPlayer(SECOND_USERNAME)?.interfaceState ?? null,
            });
        }
        const time = new Lockstep(this.harness.world, this.harness.tickDriver!, links);
        this.lockstep = time;

        for (let index = 0; index < links.length; index++) {
            await this.reachLoginScreen(time, index);
            if (index === 0 && this.options.clientRelease) {
                await links[index].client.call('release', this.options.clientRelease);
            }
            await links[index].client.call('login');
            await this.reachGame(time, index);
        }
        await time.advance(SETTLE_TICKS);
        return {
            player: new PlayerChannel(this.client),
            time,
            second: this.secondClient ? new PlayerChannel(this.secondClient) : undefined,
        };
    }

    /**
     * Logs the first player out, as the server does any logout (its save is written), and back in with the same
     * client: what a player who relogs sees, without the server restarting.
     */
    public async relog(time: Lockstep): Promise<void> {
        const player = this.serverPlayer();
        if (!player) {
            throw new Error(`The harness player ${HARNESS_USERNAME} is not in the world.`);
        }
        player.logout();
        await this.login(time);
    }

    /** Logs the first player in, once the server has them out: with the client that has been told so, or not yet. */
    public async login(time: Lockstep): Promise<void> {
        await this.stepClientUntil(time, 0, status => status.gameStatus === LOGIN_SCREEN, 'returned to the login screen');
        await this.clientAt(0).call('login');
        await this.reachGame(time, 0);
        await time.advance(SETTLE_TICKS);
    }

    private async launchClient(folder: string, username: string, cacheDir: string, musicRecording?: string): Promise<ClientProcess> {
        const clientDir = join(this.harness.workDir, folder);
        mkdirSync(clientDir, { recursive: true });
        const configPath = writeClientConfig(clientDir, {
            serverAddress: '127.0.0.1',
            gamePort: this.harness.gamePort,
            cacheDir,
            username,
            password: HARNESS_PASSWORD,
            music: musicRecording !== undefined,
            // RUNEJS_CLIENT_GPU=1 draws every scene's client with its GPU renderer, to compare it with the software one
            gpu: process.env.RUNEJS_CLIENT_GPU === '1',
            dialogueKeys: this.options.dialogueKeys,
        });
        return ClientProcess.launch({
            configPath,
            log: this.options.log,
            musicRecording,
            soundbank: musicRecording ? this.options.soundbank : undefined,
        });
    }

    /**
     * Server-side state for the final assertion. Allowed during the scenario, by design: act as a player,
     * verify as an author.
     */
    public truth(): SceneTruth {
        return this.truthOf(HARNESS_USERNAME);
    }

    /**
     * The server's view of a named player of the scene: the first, or the second.
     */
    public truthOf(username: string): SceneTruth {
        const player = this.serverPlayer(username);
        if (!player) {
            throw new Error(`The harness player ${username} is not in the world.`);
        }
        return playerTruth(player);
    }

    public async destroy(): Promise<void> {
        if (!this.harnessWorld) {
            return;
        }
        await this.lockstep?.lookAtWindows();
        await this.client?.close();
        this.client = null;
        await this.secondClient?.close();
        this.secondClient = null;
        await this.harness.close();
        // Let go of the world: the test file's closures keep this scene and its clock until the file ends
        this.lockstep?.release();
        this.lockstep = null;
        this.harnessWorld = null;
        // All are written in the log before any fails the scene
        try {
            tellWidgetFaults();
        } finally {
            try {
                tellWindowFaults();
            } finally {
                try {
                    tellMisfits();
                } finally {
                    tellServerErrors();
                }
            }
        }
    }

    private serverPlayer(username: string = HARNESS_USERNAME): Player | null {
        return this.harness.world.findPlayer(username);
    }

    /**
     * The first player's connection drops, the world goes on without it for as long as `meanwhile` has it, and their client reconnects by
     * itself and takes the same character up again. Something has to keep the character in the world, or it is logged out.
     */
    public async dropConnection(time: Lockstep, meanwhile: (tick: (ticks: number) => Promise<void>) => Promise<void>): Promise<void> {
        const character = this.serverPlayer()!;
        const { socket } = character;
        socket.destroy();
        await once(socket, 'close');
        if (!character.linkDead) {
            throw new Error('Nothing keeps the player in the world without a connection.');
        }
        await meanwhile(ticks => this.harness.tickDriver!.advance(ticks));
        // Until it is back there is only the dead connection's count of bytes, which the new one never reaches: none are waited for
        const client = this.clientAt(0);
        let inGame = false;
        for (let step = 0; step < LOGIN_STEP_BUDGET && (character.linkDead || !inGame); step++) {
            await new Promise(resolve => setTimeout(resolve, RECONNECT_STEP_MS));
            ({ inGame } = await client.call<ClientStatus>('tick', { loops: 30, awaitBytes: 0, serverTick: time.tick }));
        }
        if (character.linkDead || !inGame) {
            throw new Error(`The client did not reconnect within ${LOGIN_STEP_BUDGET} steps.`);
        }
        await this.looksNorth(client);
    }

    /** The second player's client is lost, `killed` or `frozen` (ClientProcess.lose), and the scene goes on without it. */
    public loseSecondClient(time: Lockstep, how: 'killed' | 'frozen'): void {
        if (!this.secondClient) {
            throw new Error('This scene has no second client.');
        }
        this.secondClient.lose(how);
        time.forget(this.secondClient);
    }

    /**
     * The second player opens a new client in place of the one that was lost, and logs in with it: a new login, not the
     * reconnection of a client that still knows them. The world goes on meanwhile, a tick to every client step.
     */
    public async openSecondClient(time: Lockstep): Promise<PlayerChannel> {
        const cacheDir = ensureClientCache(this.harness.builtCacheDir, resolve('.harness', 'client-cache'));
        const client = await this.launchClient('client-2', SECOND_USERNAME, cacheDir);
        this.secondClient = client;
        // A character still in the world after its client went has a dead connection, whose bytes nobody will read
        const socket = () => {
            const theirs = this.serverPlayer(SECOND_USERNAME)?.socket;
            return theirs && !theirs.destroyed ? theirs : null;
        };
        time.follow({ client, socket, windows: () => this.serverPlayer(SECOND_USERNAME)?.interfaceState ?? null });
        const index = this.client ? 1 : 0;
        await this.reachLoginScreen(time, index);
        await client.call('login');
        for (let step = 0; step < LOGIN_STEP_BUDGET; step++) {
            await time.advance(1);
            if ((await client.call<ClientStatus>('status')).inGame) {
                await this.looksNorth(client);
                await time.advance(SETTLE_TICKS);
                return new PlayerChannel(client);
            }
        }
        throw new Error('The second player did not get into the game again.');
    }

    private clientAt(index: number): ClientProcess {
        const client = index === 0 ? this.client : this.secondClient;
        if (!client) {
            throw new Error(`There is no client ${index} in this scene.`);
        }
        return client;
    }

    /**
     * A client that finds no server at its first try waits some 200 ms of real time before the next: the steps are not spent
     * faster than that lets them be, or a quick machine is through its budget before the client has tried again.
     */
    private async reachLoginScreen(time: Lockstep, index: number): Promise<void> {
        let status: ClientStatus | null = null;
        for (let i = 0; i < STARTUP_STEP_BUDGET; i++) {
            if (i >= STARTUP_STEPS_AT_ONCE) {
                await new Promise(resolve => setTimeout(resolve, 1));
            }
            status = await time.clientStep(index);
            if (status.gameStatus === LOGIN_SCREEN) {
                return;
            }
            if (status.gameStatus >= 1000) {
                throw new Error(`The client failed to start: ${status.error ?? 'unknown error'}.`);
            }
        }
        throw new Error(
            `The client did not reach the login screen within ${STARTUP_STEP_BUDGET} steps; last status ${JSON.stringify(status)}.`,
        );
    }

    /**
     * Logging in is paced by I/O, not by ticks: the login server answers when it answers, and the region loads
     * when the disk delivers it. So the server is not ticked while the client works through that. Only once the
     * client has its region does the world advance, and then only as many ticks as it takes for the first player
     * sync to arrive, which is the same number every run.
     */
    private async reachGame(time: Lockstep, index: number): Promise<void> {
        let status = await this.stepClientUntil(time, index, result => result.gameStatus >= REGION_LOADING, 'received its region');
        for (let ticks = 0; ticks < FIRST_SYNC_TICK_BUDGET; ticks++) {
            if (status.inGame) {
                await this.looksNorth(this.clientAt(index));
                return;
            }
            await time.advance(1);
            status = await this.clientAt(index).call<ClientStatus>('status');
        }
        throw new Error(`The client did not enter the game within ${FIRST_SYNC_TICK_BUDGET} ticks of loading its region.`);
    }

    /**
     * The client enters the game looking up to ten steps of its compass to either side, by a chance of its own that no seed reaches. What
     * can be clicked depends on it, and so does how many ticks a scene takes to turn the camera to a thing (`clickInView`): one seed gave
     * three different worlds.
     */
    private async looksNorth(client: ClientProcess): Promise<void> {
        await client.call('camera', { yaw: 0 });
    }

    private async stepClientUntil(
        time: Lockstep,
        index: number,
        done: (status: ClientStatus) => boolean,
        what: string,
    ): Promise<ClientStatus> {
        for (let i = 0; i < LOGIN_STEP_BUDGET; i++) {
            const status = await time.clientStep(index);
            if (done(status)) {
                return status;
            }
            if (status.gameStatus === LOGIN_SCREEN) {
                const { loginMessage } = await this.clientAt(index).call<ClientStatus>('status');
                const message = (loginMessage ?? []).filter(line => line && line !== 'null').join(' / ');
                throw new Error(`The client was returned to the login screen; the login was refused${message ? `: ${message}` : '.'}`);
            }
        }
        throw new Error(`The client had not ${what} within ${LOGIN_STEP_BUDGET} steps.`);
    }

    private assertNotBegun(action: string): void {
        if (this.begun) {
            throw new Error(`${action}() is a Director action and the scenario has already begun.`);
        }
    }
}
