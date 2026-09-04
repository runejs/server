import { mkdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import { type Player, Rights } from '@engine/world/actor/player/player';
import { type PlayerSave, defaultAppearance, defaultSettings } from '@engine/world/actor/player/player-data';
import { type SkillName, Skills, skillDetails } from '@engine/world/actor/skills';
import type { Direction } from '@engine/world/direction';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

import { ensureClientCache } from './client/client-cache';
import { writeClientConfig } from './client/client-config';
import { ClientProcess } from './client/client-process';
import { PlayerChannel } from './player';
import { type HarnessWorld, bootHarnessWorld } from './server/harness-world';
import { Lockstep } from './time';

export interface SceneOptions {
    seed: number;
    /**
     * Receives every line of output from the servers and the client. Defaults to being discarded.
     */
    log?: (line: string) => void;
}

export interface PlayerPlacement {
    at?: { x: number; y: number; level?: number };
    /**
     * Skill levels; experience is set to the minimum for each level.
     */
    skills?: Partial<Record<SkillName, number>>;
    /**
     * Inventory contents, slot by slot from the first. A bare number is one of that item.
     */
    inventory?: Array<number | Item>;
    rights?: 'user' | 'admin';
}

export interface SceneTruth {
    tick: number;
    player: {
        position: { x: number; y: number; level: number };
        inventory: Array<{ slot: number; itemId: number; amount: number }>;
        skills: Record<string, { level: number; exp: number }>;
    };
}

const HARNESS_USERNAME = 'harness';
const HARNESS_PASSWORD = 'harness';
const DEFAULT_SPAWN = { x: 3231, y: 3239, level: 0 };
const INVENTORY_SIZE = 28;
/**
 * Starting up and logging in are paced by I/O to the update and login servers, not by ticks, so these budgets are
 * deliberately generous: a cold client needs a few hundred steps just to check its cache against the update server.
 */
const STARTUP_STEP_BUDGET = 3000;
const LOGIN_STEP_BUDGET = 600;
const SETTLE_TICKS = 1;
const LOGIN_SCREEN = 10;
const REGION_LOADING = 25;
const FIRST_SYNC_TICK_BUDGET = 5;

interface ClientStatus {
    gameStatus: number;
    inGame: boolean;
    loops: number;
    error: string | null;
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
    private begun = false;

    private constructor(
        private readonly harness: HarnessWorld,
        private readonly options: SceneOptions,
    ) {}

    public static async create(options: SceneOptions): Promise<Scene> {
        const harness = await bootHarnessWorld({ seed: options.seed, log: options.log });
        return new Scene(harness, options);
    }

    public get world() {
        return this.harness.world;
    }

    public get seed(): number {
        return this.options.seed;
    }

    public async spawnNpc(npcKey: string | number, at: { x: number; y: number; level?: number }, face: Direction = 'SOUTH') {
        this.assertNotBegun('spawnNpc');
        return this.harness.world.spawnNpc(npcKey, new Position(at.x, at.y, at.level ?? 0), face);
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
     * Launches the client, logs it in, applies the player placement, and hands over the Player channel and the
     * clock. The Director is closed from here on.
     */
    public async begin(): Promise<{ player: PlayerChannel; time: Lockstep }> {
        this.assertNotBegun('begin');
        this.begun = true;

        this.writeSave();
        const cacheDir = ensureClientCache(resolve('cache'), resolve('.harness', 'client-cache'));
        const clientDir = join(this.harness.workDir, 'client');
        mkdirSync(clientDir, { recursive: true });
        const configPath = writeClientConfig(clientDir, {
            serverAddress: '127.0.0.1',
            gamePort: this.harness.gamePort,
            cacheDir,
            username: HARNESS_USERNAME,
            password: HARNESS_PASSWORD,
        });

        this.client = await ClientProcess.launch({ configPath, log: this.options.log });
        const time = new Lockstep(this.harness.world, this.harness.tickDriver, this.client, () => this.serverPlayer()?.socket ?? null);

        await this.reachLoginScreen(time);
        await this.client.call('login');
        await this.reachGame(time);
        await time.advance(SETTLE_TICKS);

        return { player: new PlayerChannel(this.client), time };
    }

    /**
     * Server-side state for the final assertion. Allowed during the scenario, by design: act as a player,
     * verify as an author.
     */
    public truth(): SceneTruth {
        const player = this.serverPlayer();
        if (!player) {
            throw new Error('The harness player is not in the world.');
        }
        const skills: SceneTruth['player']['skills'] = {};
        player.skills.values.forEach((value, index) => {
            const detail = skillDetails[index];
            if (detail) {
                skills[detail.name.toLowerCase()] = { level: value.level, exp: value.exp };
            }
        });
        return {
            tick: this.harness.world.currentTick,
            player: {
                position: { x: player.position.x, y: player.position.y, level: player.position.level },
                inventory: player.inventory.items
                    .map((item, slot) => (item ? { slot, itemId: item.itemId, amount: item.amount } : null))
                    .filter((item): item is { slot: number; itemId: number; amount: number } => item !== null),
                skills,
            },
        };
    }

    public async destroy(): Promise<void> {
        await this.client?.close();
        this.client = null;
        await this.harness.close();
    }

    private serverPlayer(): Player | null {
        return this.harness.world.findPlayer(HARNESS_USERNAME);
    }

    private async reachLoginScreen(time: Lockstep): Promise<void> {
        let status: ClientStatus | null = null;
        for (let i = 0; i < STARTUP_STEP_BUDGET; i++) {
            status = await time.clientStep();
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
    private async reachGame(time: Lockstep): Promise<void> {
        let status = await this.stepClientUntil(time, result => result.gameStatus >= REGION_LOADING, 'received its region');
        for (let ticks = 0; ticks < FIRST_SYNC_TICK_BUDGET; ticks++) {
            if (status.inGame) {
                return;
            }
            await time.advance(1);
            status = await this.client!.call<ClientStatus>('status');
        }
        throw new Error(`The client did not enter the game within ${FIRST_SYNC_TICK_BUDGET} ticks of loading its region.`);
    }

    private async stepClientUntil(time: Lockstep, done: (status: ClientStatus) => boolean, what: string): Promise<ClientStatus> {
        for (let i = 0; i < LOGIN_STEP_BUDGET; i++) {
            const status = await time.clientStep();
            if (done(status)) {
                return status;
            }
            if (status.gameStatus === LOGIN_SCREEN) {
                throw new Error('The client was returned to the login screen; the login was refused.');
            }
        }
        throw new Error(`The client had not ${what} within ${LOGIN_STEP_BUDGET} steps.`);
    }

    /**
     * The harness account's save, built from the placement. Everything not placed is what a brand-new player gets.
     */
    private writeSave(): void {
        const { at, skills: skillLevels, inventory, rights } = this.placement;

        const skills = new Skills(null as never);
        for (const [skill, level] of Object.entries(skillLevels ?? {})) {
            const skillName = skill as SkillName;
            skills.setLevel(skillName, level!);
            skills.setExp(skillName, skills.getExpForLevel(level!));
        }

        const items: (Item | null)[] = new Array(INVENTORY_SIZE).fill(null);
        (inventory ?? []).forEach((item, slot) => {
            if (slot >= INVENTORY_SIZE) {
                throw new Error(`The inventory holds ${INVENTORY_SIZE} items; ${inventory!.length} were placed.`);
            }
            items[slot] = typeof item === 'number' ? { itemId: item, amount: 1 } : item;
        });

        const save: PlayerSave = {
            username: HARNESS_USERNAME,
            passwordHash: '',
            rights: rights === 'admin' ? Rights.ADMIN : Rights.USER,
            position: { x: at?.x ?? DEFAULT_SPAWN.x, y: at?.y ?? DEFAULT_SPAWN.y, level: at?.level ?? DEFAULT_SPAWN.level },
            lastLogin: { date: new Date(), address: '127.0.0.1' },
            appearance: defaultAppearance(),
            inventory: items,
            bank: [],
            equipment: [],
            skills: skills.values,
            settings: defaultSettings(),
            savedMetadata: { tutorialProgress: 0, tutorialComplete: true },
            questList: [],
            musicTracks: [],
            achievements: [],
            friendsList: [],
            ignoreList: [],
        };

        writeFileSync(join(this.harness.saveDir, `${HARNESS_USERNAME}.json`), JSON.stringify(save, null, 4));
    }

    private assertNotBegun(action: string): void {
        if (this.begun) {
            throw new Error(`${action}() is a Director action and the scenario has already begun.`);
        }
    }
}
