import EventEmitter from 'events';
import type { AddressInfo, Socket } from 'net';
import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { EquipmentChangeType } from '@engine/action/pipe/equipment-change.action';
import type { PlayerCommandActionHook } from '@engine/action/pipe/player-command.action';
import { regionChangeActionFactory } from '@engine/action/pipe/region-change.action';
import { itemKey, itemName, reportUnhandled } from '@engine/action/unhandled';
import type { CacheRef } from '@engine/config/cache-refs';
import {
    findItem,
    findMusicTrack,
    findNpc,
    findQuest,
    findSongById,
    findSongIdAt,
    itemFamilies,
    itemIdentity,
    itemMap,
    jingleEvents,
    musicRegions,
    newPlayerKit,
    soundId,
    widgets,
} from '@engine/config/config-handler';
import type { EquipmentSlot, ItemDetails } from '@engine/config/item-config';
import { equipmentIndex, getEquipmentSlot } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { NpcDetails } from '@engine/config/npc-config';
import type { QuestKey } from '@engine/config/quest-config';
import { PlayerQuest } from '@engine/config/quest-config';
import { InterfaceState } from '@engine/interface/interface-state';
import type { Isaac } from '@engine/net/isaac';
import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { actionHookMap, questMap } from '@engine/plugins/loader';
import { SocialAccount } from '@engine/social/social';
import { colors, hexToRgb, rgbTo16Bit } from '@engine/util/colors';
import { chatHuffman } from '@engine/util/huffman';
import { random } from '@engine/util/rng';
import { daysSinceLastLogin } from '@engine/util/time';
import { getVarbitMorphIndex, isForm, setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Interruption } from '@engine/world/actor/interruption';
import type { Appearance, PlayerSettings } from '@engine/world/actor/player/player-data';
import {
    defaultAppearance,
    defaultSettings,
    loadPlayerSave,
    loadSettings,
    loadSocial,
    playerExists,
    saveAlone,
} from '@engine/world/actor/player/player-data';
import { type Quest, meetsQuestRequirement, questPointsFor, questScrollPoints, questScrollTitle } from '@engine/world/actor/player/quest';
import { Rights } from '@engine/world/actor/player/rights';
import { UNMAPPED, readSaveItems } from '@engine/world/actor/player/saved-items';
import { turnClock } from '@engine/world/actor/tick-queue';
import type { Arena, PrivateArena } from '@engine/world/arena';
import type { PlayerWidget } from '@engine/world/config/widget';
import { widgetScripts } from '@engine/world/config/widget';
import type { TileModifications } from '@engine/world/instances';
import { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import type { ContainerUpdateEvent } from '@engine/world/items/item-container';
import { ItemContainer, getItemFromContainer } from '@engine/world/items/item-container';
import type { Chunk, ChunkUpdateItem } from '@engine/world/map/chunk';
import { type ComposedMap, LEVELS } from '@engine/world/map/composed-map';
import { BLOCKS_PLAYERS, OCCUPIED_BY_ACTOR } from '@engine/world/map/occupancy';
import { Position } from '@engine/world/position';
import { MusicPlayerMode } from '@engine/world/sound/music';
import { PlayerMusic } from '@engine/world/sound/player-music';
import { logger } from '@runejs/common';
import { filestore, serverConfig } from '@server/game/game-server';
import { startsOnTutorialIsland } from '@server/game/game-server-config';
import { Subject } from 'rxjs';
import { v4 } from 'uuid';
import { Actor, queueSettled } from '../actor';
import { dialogue } from '../dialogue';
import type { Npc } from '../npc';
import type { SkillName } from '../skills';
import { CameraDirector } from './camera';
import { equipRefusals } from './equip-rules';
import { levelRefusal } from './level-refusal';
import { PlayerLock } from './lock';
import type { PlayerMetadata } from './metadata';
import type { SendMessageOptions } from './model';
import { NpcSyncTask } from './sync/npc-sync-task';
import { PlayerSyncTask } from './sync/player-sync-task';
import { type Standing, isGlided, isShortStep } from './sync/short-step';

/**
 * Run energy is kept in hundredths of a percent, as the game keeps it.
 */
export const FULL_RUN_ENERGY = 10000;
/** One percent: with less, nobody starts to run. */
export const LEAST_RUN_ENERGY = 100;
const RUN_ENERGY_COST = 67;
const RUN_ENERGY_RECOVERY = 8;
const RUN_WEIGHT_CAP_KG = 64;

/** A row in the menu of every other player. The client has five places for them. */
export interface PlayerOption {
    option: string;
    /** Its place, from 0. */
    index: number;
    placement: 'TOP' | 'BOTTOM';
    /** Not there from login: content gives and takes it by where the player is (`showPlayerOption`). */
    onlyWhenShown?: boolean;
}

export const playerOptions: PlayerOption[] = [
    {
        // Third: "Challenge" is before it at the Duel Arena (Jagex's own picture of the menu, 2006), and the client answers a
        // challenge in the chatbox with the first one's packet
        option: 'Follow',
        index: 2,
        placement: 'BOTTOM',
    },
];

/**
 * Offers another option on players, from content (a plugin's "Trade with"): players logging in from then on are shown
 * it in its place in the menu. Options that are only there when shown may share a place, as they are never shown together; two others
 * that want the same one are a fault of the content's: the plugin that asks second does not load, which stops a release (varbits:check).
 */
export const registerPlayerOption = (option: PlayerOption): void => {
    if (playerOptions.some(existing => existing.option === option.option)) {
        return;
    }
    const inTheWay = playerOptions.find(({ index, onlyWhenShown }) => index === option.index && !(onlyWhenShown && option.onlyWhenShown));
    if (inTheWay) {
        throw new Error(`"${option.option}" and "${inTheWay.option}" want the same place (${option.index}) among the options on a player.`);
    }
    playerOptions.push(option);
};

/** How a character starts on Tutorial Island: in the RuneScape Guide's house (Lost City 377's start_tutorial), bare. */
const TUTORIAL_ISLAND_KIT: typeof newPlayerKit = {
    position: { x: 3094, y: 3106, level: 0 },
    skills: {},
    equipment: [],
    inventory: [],
    bank: [],
};

export const defaultPlayerTabWidgets = () => [
    -1,
    widgets.skillsTab,
    widgets.questTab,
    widgets.inventory.widgetId,
    widgets.equipment.widgetId,
    widgets.prayerTab,
    widgets.standardSpellbookTab,
    null,
    widgets.friendsList,
    widgets.ignoreList,
    widgets.logoutTab,
    widgets.settingsTab,
    widgets.emotesTab,
    widgets.musicPlayerTab,
];

/**
 * The songs nobody has to unlock: the 435's music tab (239) has these seven always green, with no varp behind them. Scape
 * Main, Scape Original, Scape Santa, Scape Scared, Newbie Melody, Ground Scape and HomeScape.
 */
const SONGS_FROM_THE_START: readonly number[] = [0, 400, 547, 321, 62, 466, 621];

export { Rights };

/**
 * How long a player whose connection is gone stays in the world at most while something keeps them there, in ticks: a minute, as
 * Lost City 377's engine has it (World.ts, TIMEOUT_NO_RESPONSE).
 */
export const LINK_DEAD_TICKS = 100;
/** And how long, at the very most, for what has to be finished first, as a death: past this something has failed, and it holds nobody. */
export const FINISHED_BY_TICKS = 5 * LINK_DEAD_TICKS;

/** What keeps a player in the world whose connection is gone, besides an encounter. */
export interface LostPlayerHold {
    /** Kept while it says so, for LINK_DEAD_TICKS at most. */
    keeps: (player: Player) => boolean;
    /** Kept while it says so, for FINISHED_BY_TICKS at most: what has begun with them is finished first. */
    finishes?: (player: Player) => boolean;
    /** Notes, as a new login of theirs takes the place of the one who was kept, what it is to give to that one. */
    carries?: (player: Player) => (next: Player) => void;
}

const lostPlayerHolds = new Map<string, LostPlayerHold>();

/** Sets the hold kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const holdLostPlayers = (name: string, hold: LostPlayerHold): void => {
    lostPlayerHolds.set(name, hold);
};

/**
 * A player character within the game world.
 */
export class Player extends Actor {
    public readonly clientUuid: number;
    public readonly username: string;
    /** The options on other players that content has given them, each with who gives it. */
    private readonly shownPlayerOptions = new Map<string, Set<string>>();
    public readonly passwordHash: string;
    public readonly playerUpdateTask: PlayerSyncTask;
    public readonly npcUpdateTask: NpcSyncTask;
    public readonly numericInputEvent: Subject<number>;
    /** The names typed into "Enter name:". */
    public readonly nameInputEvent = new Subject<string>();
    public readonly personalInstance = new WorldInstance(v4());
    public readonly interfaceState = new InterfaceState(this);
    /** What holds the player in place: a cutscene playing for them, or an encounter they may not leave. */
    public readonly lock = new PlayerLock();
    /** RuneScript's `walktrigger`: what a player who is held in place sets off by trying to walk, by content. */
    public walkTrigger: (() => void) | null = null;
    /** What the player hears: the area's song, unless a fight or cutscene holds the music. */
    public readonly music = new PlayerMusic(this);
    public isLowDetail: boolean;
    public trackedPlayers: Player[];
    public trackedNpcs: Npc[];
    public savedMetadata: { [key: string]: any } = {};
    /**
     * The sprite drawn over the player's head, as a protection prayer shows; -1 for none. Content sets it and
     * flags the appearance.
     */
    public headIcon: number = -1;
    private _runEnergy: number = FULL_RUN_ENERGY;
    /**
     * The skull over a player who attacked another unprovoked; -1 for none.
     */
    public skullIcon: number = -1;
    public sessionMetadata: { [key: string]: any } = {};
    public quests: PlayerQuest[] = [];
    /** The stance a script has put on (a log balance's walk), sent over the weapon's; null when none. */
    public stanceOverride: number[] | null = null;
    /** The item a script shows in the player's right hand, their weapon and shield hidden, by game id; null when none. */
    public shownInHand: number | null = null;
    /** What the client shows in place of the combat level, as "(skill-N)": a rank in the Games Room; 0 for none. */
    public skillTotal: number = 0;
    /** Nothing of the player is drawn, for them or anybody else: a script has them out of the picture where they stand. */
    public unseen: boolean = false;
    public musicTracks: Array<number> = [...SONGS_FROM_THE_START];
    public achievements: string[] = [];
    /** Their friends, ignores and private chat, which the world's `social` looks after. */
    public readonly social = new SocialAccount(this);
    /** The cutscene camera: where it stands and what it looks at while it is away from the player. */
    public readonly camera = new CameraDirector(this);
    public playerEvents: EventEmitter = new EventEmitter();

    /**
     * Override the Actor's `metadata` property to provide a more specific type.
     *
     * You cannot guarantee that this will be populated with data, so you should always check for the existence of the
     * metadata you are looking for before using it.
     *
     * @author jameskmonger
     */
    public readonly metadata: Actor['metadata'] & Partial<PlayerMetadata> = {};

    private _socket: Socket;
    private _inCipher: Isaac;
    private _outCipher: Isaac;
    private _linkDead = false;
    /** A client took this character up again since its last update: what was sent while it was gone went nowhere. */
    private cameBack = false;
    private readonly logoutListeners = new Set<() => void>();
    private readonly sidebarWidgets = new Map<number, number | null>();
    /** What a side tab shows for now in place of what it holds: another window, or nothing. */
    private readonly tabsForNow = new Map<number, number | null>();
    private readonly _outgoingPackets: OutboundPacketHandler;
    private readonly _equipment: ItemContainer;
    private _rights: Rights;
    private _loginDate: Date;
    private _lastAddress: string;
    private firstTimePlayer: boolean;
    private _appearance: Appearance;
    private queuedWidgets: PlayerWidget[];
    private _carryWeight: number;
    private _settings: PlayerSettings;
    private _nearbyChunks: Chunk[];
    /** The map put together from pieces that the client has just been sent, and is yet to hear of the changes on its other floors. */
    private floorsToTell: ComposedMap | null = null;
    /** Where the clients have the player since the last tick was sent. */
    private lastSeen: Standing | null = null;
    /** Whether this tick's teleport is a jump to the clients however short it is ({@link appearAt}). */
    private appearsAtOnce = false;
    /** The client was sent a map in this tick. */
    private mapMoved = false;
    /** Whether that map was put together from pieces. */
    private mapHasPieces = false;
    private _arena: PrivateArena | null = null;
    /** Where the player belongs while something has them stand elsewhere in the shared world for a while: a cutscene, a view from afar. */
    public awayFrom: Position | null = null;

    public constructor(
        socket: Socket,
        inCipher: Isaac,
        outCipher: Isaac,
        clientUuid: number,
        username: string,
        password: string,
        isLowDetail: boolean,
    ) {
        super('player');

        this._socket = socket;
        this._inCipher = inCipher;
        this._outCipher = outCipher;
        this.clientUuid = clientUuid;
        this.username = username;
        this.passwordHash = password;
        // Nobody is anything more until their save says so: loading it sets the rights (a new player's are USER).
        this._rights = Rights.USER;
        this.isLowDetail = isLowDetail;
        this._outgoingPackets = new OutboundPacketHandler(this);
        this.playerUpdateTask = new PlayerSyncTask(this);
        this.npcUpdateTask = new NpcSyncTask(this);
        this.trackedPlayers = [];
        this.trackedNpcs = [];
        this.queuedWidgets = [];
        this._carryWeight = 0;
        this._equipment = new ItemContainer(14);
        this.numericInputEvent = new Subject<number>();
        this._nearbyChunks = [];

        this.loadSaveData();
    }

    public async init(): Promise<void> {
        super.init();

        this.updateFlags.mapRegionUpdateRequired = true;
        this.updateFlags.appearanceUpdateRequired = true;

        const playerChunk = activeWorld.chunkManager.getChunkForWorldPosition(this.position);
        playerChunk.addPlayer(this);

        this.outgoingPackets.updateCurrentMapChunk();
        // The client keeps a script's camera, and any swaying, over a logout. The game sends this at login too (147 of 501 OSRS recordings)
        this.outgoingPackets.resetCamera();
        this.outgoingPackets.chatboxMessage(this.savedMetadata.welcome ?? 'Welcome to RuneJS.');

        for (const item of this.equipment.items) {
            if (item) {
                await this.equipmentEvent(item.itemId, 'equip');
            }
        }

        if (this.firstTimePlayer) {
            if (!startsOnTutorialIsland(serverConfig)) {
                this.interfaceState.openWidget(widgets.characterDesign, {
                    slot: 'screen',
                    multi: false,
                });
            }
        } else if (serverConfig.showWelcome && this.savedMetadata.tutorialIslandStep === undefined) {
            const daysSinceLogin = daysSinceLastLogin(this.loginDate);
            let loginDaysStr = '';

            if (daysSinceLogin <= 0) {
                loginDaysStr = 'earlier today';
            } else if (daysSinceLogin === 1) {
                loginDaysStr = 'yesterday';
            } else {
                loginDaysStr = daysSinceLogin + ' days ago';
            }
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreenChildren.question,
                1,
                `Want to help RuneJS improve?\\nSend us a pull request over on Github!`,
            );
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                13,
                `You last logged in @red@${loginDaysStr}@bla@ from: @red@${this.lastAddress}`,
            );
            this.outgoingPackets.updateWidgetString(widgets.welcomeScreen, 16, `You have @yel@0 unread messages\\nin your message centre.`);
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                14,
                `\\nYou have not yet set any recovery questions.\\nIt is @lre@strongly@yel@ recommended that you do so.\\n\\nIf you don't you will be @lre@unable to recover your\\n@lre@password@yel@ if you forget it, or it is stolen.`,
            );
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                22,
                `To change your recovery questions:\\n1) Logout and return to the frontpage of this website.\\n2) Choose 'Set new recovery questions'.`,
            );
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                17,
                `\\nYou do not have a Bank PIN.\\nPlease visit a bank if you would like one.`,
            );
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                21,
                `To start a subscripton:\\n1) Logout and return to the frontpage of this website.\\n2) Choose 'Start a new subscription'`,
            );
            this.outgoingPackets.updateWidgetString(
                widgets.welcomeScreen,
                19,
                `You are not a member.\\n\\nChoose to subscribe and\\nyou'll get loads of extra\\nbenefits and features.`,
            );

            this.interfaceState.openWidget(widgets.welcomeScreen, {
                slot: 'full',
                containerId: widgets.welcomeScreenChildren.question,
                // The welcome screen's main button does not trigger the button packet
                // @todo read this from elsewhere to mark the welcome screen as closed
                doNotRegister: true,
            });
        }

        this.tellOwnState();
        this.startSong();

        this.inventory.containerUpdated.subscribe(event => this.inventoryUpdated(event));
        this.playerEvents.on('exp', amt => {
            logger.info(`Player should have been awarded ${amt} exp if this was hooked up.`);
        });

        // Walking off or clicking something else closes whatever interface was open
        this.interrupted$.subscribe(reason => {
            if (reason === 'movement' || reason === 'interaction') {
                this.interfaceState.closeAllSlots();
            }
        });

        this._loginDate = new Date();
        this._lastAddress = (this._socket?.address() as AddressInfo)?.address || '127.0.0.1';

        if (this.rights === Rights.ADMIN) {
            this.sendCommandList(actionHookMap.player_command as PlayerCommandActionHook[]);
        }
        this.outgoingPackets.resetAllClientConfigs();

        await this.actionPipeline.call('player_init', { player: this });

        activeWorld.spawnWorldItems(this);

        this.chunkChanged(playerChunk);

        this.outgoingPackets.flushQueue();
        logger.info(`${this.username}:${this.worldIndex} has logged in.`);
    }

    /**
     * Whether the player's connection is gone but their character is still in the world, held there by an encounter or a fight.
     */
    public get linkDead(): boolean {
        return this._linkDead;
    }

    /**
     * The client's connection has gone. A player whom an encounter or other content holds (`holdLostPlayers`: a fight, a
     * death), or who is in the middle of something (`comesToAnEnd`), stays in the world: it plays out without them (they can die in
     * it), and they are logged out once it lets go of them or after LINK_DEAD_TICKS, whichever comes first. A reconnection meanwhile
     * picks the same character up (`reattach`). Anyone else is logged out at once.
     */
    public connectionLost(): void {
        if (!this.active || this._linkDead) {
            return;
        }
        const holds = [...lostPlayerHolds.values()];
        const answering = this.hasBoxOpen();
        const isHeld = (tick: number): boolean =>
            (tick < FINISHED_BY_TICKS && holds.some(hold => hold.finishes?.(this))) ||
            (tick < LINK_DEAD_TICKS &&
                // A tick at least for what waited on the box about to be shut, which may hold them from then on
                ((tick === 0 && answering) ||
                    this.lock.has('encounter') ||
                    this.lock.playingOut ||
                    this.delayManager.isDelayed() ||
                    holds.some(hold => hold.keeps(this))));
        const failed = (error: unknown): void => {
            logger.error(`${this.username} is let go: what held them after their connection was lost failed.`);
            logger.error(error);
        };
        const held = (tick: number): boolean => {
            try {
                return isHeld(tick);
            } catch (error) {
                failed(error);
                return false;
            }
        };
        if (!held(0)) {
            this.logout();
            return;
        }
        this._linkDead = true;
        logger.info(`${this.username} lost their connection in the middle of something; held in the world.`);
        const lost = this._socket;
        // Not once a client has come back, though it be gone again in the same tick: that loss is waited out by itself, from its beginning
        const isGone = (): boolean => this._linkDead && this._socket === lost;
        const holdOut = async (): Promise<void> => {
            try {
                // Nobody is there to answer what is on their screen: a trade ends for the other at once, a shop is left. An
                // encounter's own words stay up, for whoever reconnects to it
                if (!this.lock.has('encounter')) {
                    this.interfaceState.closeAllSlots();
                }
                for (let tick = 0; isGone() && held(tick); tick++) {
                    await activeWorld.ticks(1);
                }
            } catch (error) {
                failed(error);
            }
            if (isGone()) {
                this._linkDead = false;
                this.logout();
            }
        };
        void holdOut();
    }

    /** Whether a window or box is open that a script may wait on. */
    private hasBoxOpen(): boolean {
        return this.interfaceState.hasModalOpen() || this.interfaceState.widgetOpen('chatbox');
    }

    /**
     * Before the player leaves of their own will, lets what has begun with them come to its end: their windows are shut, which a
     * conversation takes as walking away, and a script that holds them runs on until it lets go, LINK_DEAD_TICKS at most. So a fare
     * that is paid gets them there, and a teleport's runes too. Lost City 377's engine lets nobody go before that (World.ts,
     * processLogouts: closeModal, and then only one who `canAccess`).
     *
     * UNVERIFIED (CB-60): that the game of 2006 did so. A film of somebody logging out or shutting the window at sea or in the middle of
     * a teleport, and where they come back, would settle it.
     */
    public async comesToAnEnd(): Promise<void> {
        const answering = this.hasBoxOpen();
        const goesOn = (tick: number): boolean => (tick === 0 && answering) || this.lock.playingOut || this.delayManager.isDelayed();
        try {
            if (answering) {
                this.interfaceState.closeAllSlots();
            }
            for (let tick = 0; this.active && tick < LINK_DEAD_TICKS && goesOn(tick); tick++) {
                await activeWorld.ticks(1);
            }
        } catch (error) {
            logger.error(`${this.username} is let go: what was to come to its end before they leave failed.`);
            logger.error(error);
        }
    }

    /**
     * The player has logged in anew, from a client that knows nothing, while their character was kept in the world: it is saved
     * and leaves now, so that they get themselves back as they stood, and what goes on with them goes on with the one who comes
     * in (`carries`), which is told what by the function this resolves to. What has begun with them, as a death, is finished
     * first. Null when they may not come in yet: an encounter cannot be entered halfway, only reconnected to.
     */
    public async makeWay(): Promise<((next: Player) => void) | null> {
        const holds = [...lostPlayerHolds.values()];
        const goesOn = (tick: number): boolean =>
            (tick < FINISHED_BY_TICKS && holds.some(hold => hold.finishes?.(this))) ||
            (tick < LINK_DEAD_TICKS && (this.lock.playingOut || this.delayManager.isDelayed()));
        for (let tick = 0; this._linkDead && goesOn(tick); tick++) {
            await activeWorld.ticks(1);
        }
        if (!this.active) {
            return () => undefined;
        }
        if (!this._linkDead || this.lock.has('encounter')) {
            return null;
        }
        const carried = holds.map(hold => hold.carries?.(this));
        this._linkDead = false;
        this.logout();
        return next => carried.forEach(give => give?.(next));
    }

    /**
     * A reconnecting client takes over a link-dead player: the game carries on writing to the new connection, and
     * the client, which kept its own state through the reconnection, resumes where it was. The world round it and the
     * character's own state may have changed meanwhile, so its next update has all of that anew.
     */
    public reattach(socket: Socket, inCipher: Isaac, outCipher: Isaac): void {
        this._socket = socket;
        this._inCipher = inCipher;
        this._outCipher = outCipher;
        this._outgoingPackets.attach(socket);
        this._linkDead = false;
        this.cameBack = true;
        // Their client still shows what was closed while it was away
        if (!this.interfaceState.hasAnyOpen()) {
            this._outgoingPackets.closeActiveWidgets();
        }
        logger.info(`${this.username} reconnected.`);
    }

    /**
     * Calls the listener once when the player logs out, while they are still in the world and before they are saved.
     * Returns a function that takes the listener off again.
     */
    public onLogout(listener: () => void): () => void {
        this.logoutListeners.add(listener);
        return () => this.logoutListeners.delete(listener);
    }

    public overhead(text: string): void {
        this.updateFlags.overheadText = text;
    }

    /** The name as the client shows it, and so every message that names the player: "Harness 1" for "harness_1". */
    public get displayName(): string {
        return this.username
            .split(/[_ ]+/)
            .filter(Boolean)
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    public logout(): void {
        if (!this.active) {
            return;
        }
        const goes = this.takesLeave();
        this.saveForGood();
        goes();
    }

    /**
     * The first half of a log out: whatever held the player ends, and gives back or takes what it has to, while they are still in the world. Then they are to
     * be saved, and the second half, which this gives back, has them gone. A server that stops has everybody take their leave, and saves them all once.
     */
    public takesLeave(): () => void {
        // Each step is on its own: one that fails must not keep the player's save from being written, nor their slot
        const attempt = (what: string, work: () => void): void => {
            try {
                work();
            } catch (error) {
                logger.error(`${this.username} logs out all the same, though this failed: ${what}.`);
                logger.error(error);
            }
        };

        // Whatever held the player (a cutscene, an encounter) stops and cleans up while they are still in the world
        attempt('letting go of what held them', () => this.lock.breakAll('logout'));

        // Whatever the player was part of with someone else (a trade) ends for both, before the save
        for (const listener of [...this.logoutListeners]) {
            attempt('a listener', listener);
        }
        this.logoutListeners.clear();

        // A player who logs out in an arena is saved where they were before it opened
        const arena = this._arena;
        if (arena) {
            attempt('leaving the arena', () => arena.leave('logout'));
        }
        // Where they stand to the world's lists, before they are said to be elsewhere for the save
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(this.position);
        if (arena) {
            this.position = arena.returnPosition;
        }
        if (this.position.level > 3) {
            this.position.level = 0;
        }

        return () => this.goes(chunk, attempt);
    }

    private goes(chunk: Chunk, attempt: (what: string, work: () => void) => void): void {
        // NPCs spawned for this player alone leave with them
        for (const npc of activeWorld.npcList) {
            if (npc && npc.instanceId === this.personalInstance.instanceId) {
                attempt(`removing ${npc.key}`, () => npc.despawn());
            }
        }

        attempt('ending their tasks', () => this.destroy());
        this.active = false;
        attempt('ending their walk', () => this.walkingQueue.movementEvent.complete());
        attempt('telling their client', () => this.outgoingPackets.logout());
        attempt('leaving their instance', () => (this.instance = null));
        attempt('leaving the map', () => chunk.removePlayer(this));
        activeWorld.deregisterPlayer(this);
        this.forgetWhoWasNear();
        activeWorld.social.loggedOut(this.social);

        logger.info(`${this.username} has logged out.`);
    }

    /**
     * One who has left keeps no one: a script that still holds the player would hold everyone their client was shown. One who is back
     * is shown them again.
     */
    private forgetWhoWasNear(): void {
        this.trackedPlayers = [];
        this.trackedNpcs = [];
    }

    /** Saves the player, and with them everybody: what they have got of somebody is in both saves then, or in neither (save-files.ts). Whether they were. */
    public save(): boolean {
        return activeWorld.saveEverybody().has(this);
    }

    /** Before they go: there is no next minute for them, so they are saved alone if all of them cannot be. */
    private saveForGood(): void {
        if (!this.save()) {
            saveAlone(this);
        }
    }

    public onNpcKill(npc: Npc) {
        console.log('killed npc');
    }
    /**
     * Should be fired whenever the player's chunk changes. This will fire off chunk updates for all chunks not
     * already tracked by the player - all the new chunks that are coming into view.
     * @param chunk The player's new active map chunk.
     */
    /**
     * The arena the player is in, if any: a private copy of a place (see `openArena`).
     */
    public get arena(): Arena | null {
        return this._arena;
    }

    /**
     * Where a save puts the player: out of whatever would be gone by their next login. Not only a log out's save: the server writes one every minute, and
     * may stop after any of them.
     */
    public get savedPosition(): Position {
        return this._arena?.returnPosition ?? this.awayFrom ?? this.position;
    }

    public enteredArena(arena: PrivateArena): void {
        this._arena = arena;
    }

    public leftArena(arena: PrivateArena): void {
        if (this._arena === arena) {
            this._arena = null;
        }
    }

    /**
     * Tells the client the character's own state as the server has it: at a login, and again to a client that reconnects, which may have
     * missed any of it. What belongs to a login alone (the greeting, the `player_init` hooks) is not in here.
     */
    private tellOwnState(): void {
        this.skills.values.forEach((skill, index) => this.outgoingPackets.updateSkill(index, this.skills.getLevel(index), skill.exp));
        this.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, this.inventory);
        this.outgoingPackets.sendUpdateAllWidgetItems(widgets.equipment, this.equipment);
        for (const { option, index, placement, onlyWhenShown } of playerOptions) {
            if (!onlyWhenShown || this.shownPlayerOptions.has(option)) {
                this.outgoingPackets.updatePlayerOption(option, index, placement);
            }
        }
        this.updateBonuses();
        this.updateCarryWeight(true);
        this.outgoingPackets.updateRunEnergy(Math.floor(this._runEnergy / 100));
        this.updateQuestTab();
        this.updateMusicTab();
    }

    /**
     * Has the client told again where it is and what and who is about: the map (which it passes over when it has that one), everybody
     * near (it lets go of all it knew of, whom the update no longer counts), themselves with what they wear, and the state of the chunks.
     */
    private showWorldAnew(): void {
        this.updateFlags.mapRegionUpdateRequired = true;
        this.updateFlags.appearanceUpdateRequired = true;
        this.forgetWhoWasNear();
        this.refreshChunks();
    }

    /**
     * Sends every nearby chunk's state again after the next sync, from the player's current instance: after the
     * player changes instance, what the client shows of doors and other changed objects belongs to the old one.
     */
    public refreshChunks(): void {
        this._nearbyChunks = [];
        if (!this.metadata.updateChunk) {
            const chunk = activeWorld.chunkManager.getChunkForWorldPosition(this.position);
            this.metadata.updateChunk = { newChunk: chunk, oldChunk: chunk };
        }
    }

    /**
     * Tells the client of the chunks that have come near. One past the edge of its map is not among them: it is told of when the map has moved on and
     * reaches it, and not taken for told before.
     */
    public chunkChanged(chunk: Chunk): void {
        const nearbyChunks = activeWorld.chunkManager.getSurroundingChunks(chunk).filter(each => this.outgoingPackets.isOnMap(each));
        this.sendChunkUpdates(nearbyChunks.filter(each => !this._nearbyChunks.some(known => known.equals(each))));
        this._nearbyChunks = nearbyChunks;
    }

    public async tick(): Promise<void> {
        await super.tick();
        this.updateRunEnergy();

        return new Promise<void>(resolve => {
            resolve();
        });
    }

    /**
     * Run energy, in hundredths of a percent. A tick spent running costs 67 plus up to another 67 at 64 kg
     * carried; any other tick gives back eight plus a sixth of the agility level, as the game had it. At
     * nothing left the run setting goes off and the client is told.
     */
    public get runEnergy(): number {
        return this._runEnergy;
    }

    /**
     * Running costs nothing: an operator's grant, kept with the player's save. Energy stays full.
     */
    public get unlimitedRun(): boolean {
        return this.savedMetadata.unlimitedRun === true;
    }

    public set unlimitedRun(unlimited: boolean) {
        if (unlimited) {
            this.savedMetadata.unlimitedRun = true;
            this.setRunEnergy(FULL_RUN_ENERGY);
        } else {
            delete this.savedMetadata.unlimitedRun;
        }
    }

    private updateRunEnergy(): void {
        // A player a script holds neither spends nor recovers (Lost City 377, Player.updateEnergy)
        if (this.lock.has('cutscene')) {
            return;
        }
        const ran = this.runDirection !== -1;
        if (ran && this.unlimitedRun) {
            return;
        }
        if (ran) {
            const weight = Math.min(Math.max(this._carryWeight, 0), RUN_WEIGHT_CAP_KG);
            this.setRunEnergy(this._runEnergy - (RUN_ENERGY_COST + Math.floor((RUN_ENERGY_COST * weight) / RUN_WEIGHT_CAP_KG)));
        } else if (this._runEnergy < FULL_RUN_ENERGY) {
            this.setRunEnergy(this._runEnergy + RUN_ENERGY_RECOVERY + Math.floor(this.skills.agility.levelForExp / 6));
        }
    }

    /**
     * Sets the run energy, tells the client when the whole percentage changes, and turns running off at none.
     */
    public setRunEnergy(energy: number): void {
        const before = this._runEnergy;
        this._runEnergy = Math.max(0, Math.min(FULL_RUN_ENERGY, Math.floor(energy)));
        if (Math.floor(before / 100) !== Math.floor(this._runEnergy / 100)) {
            this.outgoingPackets.updateRunEnergy(Math.floor(this._runEnergy / 100));
        }
        if (this._runEnergy < LEAST_RUN_ENERGY) {
            this.walkingQueue.runsThisWalk = false;
        }
        if (this._runEnergy === 0 && this.settings.runEnabled) {
            this.settings.runEnabled = false;
            this.outgoingPackets.updateClientConfig(widgetScripts.runMode, 0);
        }
    }

    /**
     * Takes run energy away, as the whip's special does, and says how much actually went.
     */
    public drainRunEnergy(amount: number): number {
        const before = this._runEnergy;
        this.setRunEnergy(before - amount);
        return before - this._runEnergy;
    }

    /**
     * Sends the map region if one is due, then the sync packets. The region goes out here rather than in
     * `tick()` because a teleport can happen after `tick()` has run, from a tick-queue continuation or a hook
     * that resolves later in the same tick: the sync encoder would still mark the movement as a region change,
     * but the client would never be sent the region, and `reset()` would then drop the flag.
     */
    public async update(): Promise<void> {
        if (this.cameBack) {
            this.cameBack = false;
            this.showWorldAnew();
            this.tellOwnState();
            this.metadata.configs?.forEach((value, configId) => this.outgoingPackets.updateClientConfig(configId, value));
        }
        const regionSent = this.updateFlags.mapRegionUpdateRequired;
        this.mapMoved = regionSent;
        this.mapHasPieces = false;
        if (regionSent) {
            const { map, cutOut } = this.instance;
            this.floorsToTell = map?.covers(this.position) ? map : null;
            const pieces = this.floorsToTell ?? (cutOut?.pieceAt(this.position) ? cutOut : null);
            if (pieces) {
                this.mapHasPieces = true;
                this.outgoingPackets.sendComposedMap(pieces);
            } else {
                this.outgoingPackets.updateCurrentMapChunk();
            }
        }
        // Camera targets are tiles of the region the client has loaded, so they go after it
        this.camera.flush(regionSent);

        await Promise.all([this.playerUpdateTask.execute(), this.npcUpdateTask.execute()]);
        if (!this.active) {
            // Logged out earlier in this tick
            this.forgetWhoWasNear();
        }
    }

    public async reset(): Promise<void> {
        return new Promise<void>(resolve => {
            this.updateFlags.reset();

            this.outgoingPackets.flushQueue();

            if (this.floorsToTell) {
                this.tellOtherFloors(this.floorsToTell);
                this.floorsToTell = null;
            }

            if (this.metadata.updateChunk) {
                const { newChunk, oldChunk } = this.metadata.updateChunk;
                oldChunk.removePlayer(this);
                newChunk.addPlayer(this);
                this.chunkChanged(newChunk);
                this.metadata.updateChunk = undefined;
            } else if (this.mapMoved) {
                // Another map around the same chunk may reach some that the last one did not
                this.chunkChanged(activeWorld.chunkManager.getChunkForWorldPosition(this.position));
            }
            this.mapMoved = false;
            // What has changed on the map goes out in the tick of the map, or a door left open is seen shut for a tick. It goes after the sync,
            // which tells the client the floor it is on. A map of pieces is a tick ahead of it, as in OSRS (57 recordings: of what came in those
            // two ticks, 6,669 changes of 7,165 in that of an ordinary map, 83,257 of 85,466 in the one after a map of pieces).
            if (!this.mapHasPieces) {
                this.outgoingPackets.flushQueue();
            }

            if (this.metadata.teleporting) {
                this.metadata.teleporting = undefined;
            }
            this.lastSeen = { position: this.position.copy(), instance: this.instance };
            this.appearsAtOnce = false;

            resolve();
        });
    }

    /**
     * Whether the clients are to have the player appear where a teleport of this tick has put them. A short one they walk
     * ({@link isShortStep}), and to the end of a glide they take them by themselves ({@link isGlided}).
     */
    public get appearsAnew(): boolean {
        const isTakenThere = this.updateFlags.exactMove ? isGlided : isShortStep;
        return !!this.metadata.teleporting && (this.appearsAtOnce || !isTakenThere(this.lastSeen, this));
    }

    /**
     * Fetches the player's number of quest points based off of their completed quests.
     */
    public getQuestPoints(): number {
        return questPointsFor(this.quests ?? [], questMap);
    }

    /**
     * Fetches a player's quest progression details.
     * @param questId The ID of the quest to find the player's status on.
     */
    public getQuest(questId: string): PlayerQuest {
        let playerQuest = this.quests.find(quest => quest.questId === questId);
        if (!playerQuest) {
            playerQuest = new PlayerQuest(questId);
            this.quests.push(playerQuest);
        }

        return playerQuest;
    }

    /**
     * Checks if the player has unlocked the required stage of a quest
     * @param questId The ID of the quest to find the player's status on.
     * @param minimumStage The minimum quest stage required, defaults to completed
     * @return whether the player has reached the stage; never for a quest this server does not define
     */
    public hasQuestRequirement(questId: string, minimumStage: QuestKey = 'complete'): boolean {
        return meetsQuestRequirement(this.quests, questMap, questId, minimumStage);
    }

    /**
     * Sets a player's quest progress to the specified value.
     * @param questId The ID of the quest to set the progress of.
     * @param progress The progress to set the quest to.
     */
    public setQuestProgress(questId: string, progress: QuestKey): void {
        const questData = findQuest(questId);

        if (!questData) {
            logger.warn(`Quest data not found for ${questId}`);
            return;
        }

        let playerQuest = this.quests.find(quest => quest.questId === questId);
        if (!playerQuest) {
            playerQuest = new PlayerQuest(questId);
            this.quests.push(playerQuest);
        }

        if (progress !== 'complete' || playerQuest.complete) {
            // Under way (or set back after completion, which keeps it complete). The line turns yellow on the way
            // out of stage 0 (a miniquest has no line).
            const starting = playerQuest.progress === 0 && !playerQuest.complete && progress !== 0;
            playerQuest.progress = progress;
            if (starting && questData.questTabId !== undefined) {
                this.modifyWidget(widgets.questTab, { childId: questData.questTabId, textColor: colors.yellow });
            }
            this.sendQuestVarps(questData);
        } else {
            playerQuest.complete = true;
            playerQuest.progress = 'complete';
            // The quest is complete already, so the total includes its points; adding them again showed 2 for a
            // first one-point quest.
            this.outgoingPackets.updateClientConfig(widgetScripts.questPoints, this.getQuestPoints());
            if (questData.questTabId !== undefined) {
                this.modifyWidget(widgets.questTab, { childId: questData.questTabId, textColor: colors.green });
            }
            // Queued before the rewards, so the scroll comes before a level-up they bring (Lost City's
            // send_quest_complete, then stat_advance)
            if (questData.onComplete.questCompleteWidget) {
                void this.showWhenFree(() => this.showQuestComplete(questData), { wait: 0 });
            }

            this.sendQuestVarps(questData);

            if (questData.onComplete.giveRewards) {
                questData.onComplete.giveRewards(this);
            }
        }
    }

    /**
     * The player begins something, by a click of theirs: a box over the chat that waits for nothing, a level-up's, or asks what to make, is
     * shut, as Lost City's engine shuts it (clearPendingAction, in the handler of each such click), and their weak work ends. Left standing,
     * the box would have the client write the next line over it, "Click to continue", and over any box after it. Moving an item in the pack
     * begins nothing, and nor does what the game has the player do by itself. What a thing or a person clicked on ends is said by `interact`,
     * so such a click gives no reason.
     */
    public begins(by?: Interruption): void {
        if (this.interfaceState.widgetSlots.chatbox?.multi && !this.delayManager.isDelayed()) {
            this.interfaceState.closeWidget('chatbox');
        }
        if (by) {
            this.interrupt(by);
        }
    }

    /** How much work is under way that levels are told after. */
    private levelsWaitFor = 0;
    /** How many levels have been gained whose box has not come yet. */
    private levelsToTell = 0;

    /** Whether a level's box stands, or is about to: two gained at once are told one after the other. */
    public get hearsOfALevel(): boolean {
        return this.interfaceState.tellsOfALevel || (this.levelsToTell > 0 && this.levelsWaitFor === 0);
    }

    /**
     * Work whose levels are told when all of it is over: the bars hammered at one choosing, and jewellery, for which Lost City's scripts
     * hold the player fast, so that nothing opens before the last piece.
     */
    public async tellsLevelsAfter(work: () => Promise<void>): Promise<void> {
        this.levelsWaitFor++;
        try {
            await work();
        } finally {
            this.levelsWaitFor--;
        }
    }

    /**
     * Shows something once the player has nothing open in the chat area and no screen: a quest's scroll, a level-up. In
     * the order asked, each waiting for a screen the one before it opened, as the game's queued scripts do. It is shown
     * in the same step as the check: the tick queue lets everything due on a tick go at once, so what came second would
     * otherwise find no screen open yet, and be hidden under the first. Not shown at all to a player who has left.
     *
     * `wait` is how many ticks it comes after it is asked for, and after the click that closes what was in its way. None for a
     * quest's scroll, which opens in the tick its conversation's last page is clicked away (OSRS: cap1695 t2411, cap3333 t1260, and
     * all 31 recorded), and in that of a script's last pause (a treasure dug up, on film: SInMQzx1K1I 6:41.5, Gk55SKrpRGE 19:00.5);
     * asked for by what was clicked itself, it comes the tick after ({@link goesOnFromPause}). One for a level-up, which is never on the
     * tick of its experience (34 at one tick, 93 at two), and comes a tick after a box is clicked away (cap1843 t7571): another
     * level-up's too, which it never opens over (44 recorded, 36 of them one tick after; cap70 t3458, t3925). So does a screen that
     * is closed: a quest's scroll is gone, the game behind it seen, before the level-up opens (FVdWI8uTVH8, 25 May 2007, 5:41). A blow
     * that shuts the scroll brings the level-up with it (zmYEl97Smxs, 21 July 2006, 3:45.4; FZZRg4PFBj8, 16 September 2006, 0:46.0).
     */
    public async showWhenFree(show: () => void, { wait, isOfALevel = false }: { wait: 0 | 1; isOfALevel?: boolean }): Promise<void> {
        const busy = (): boolean =>
            this.interfaceState.widgetOpen('chatbox') || this.interfaceState.hasModalOpen() || (isOfALevel && this.levelsWaitFor > 0);
        // The turn in which something was last closed: a click between two turns is played in the coming one, but a monster's blow comes
        // before the player's turn, and what it closed was gone by then. The tick queue holds what is due while a screen is open, so it
        // may come out of its wait in the very turn the screen is gone
        let closedIn = -1;
        const closings = this.interfaceState.closed.subscribe(() => {
            closedIn = this.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1);
        });
        if (isOfALevel) {
            this.levelsToTell++;
        }
        try {
            if (wait === 0 && this.goesOnFromPause) {
                // The rest of the script's step first
                await Promise.resolve();
                if (!busy()) {
                    show();
                    return;
                }
            }
            for (let ticks: number = wait; ; ticks = 1) {
                await this.tickQueue.requestTicks({ ticks });
                if (wait > 0) {
                    // After all else the turn's queue brings, as Lost City's engine queue is played after the player's own: whoever
                    // strikes back at the blow would shut it again
                    await queueSettled();
                }
                if (!busy() && (wait === 0 || closedIn !== this.tickQueue.currentTick)) {
                    break;
                }
            }
        } catch {
            return;
        } finally {
            closings.unsubscribe();
            if (isOfALevel) {
                this.levelsToTell--;
            }
        }
        show();
    }

    /**
     * The quest's completion as the player sees it, as 2004scape's and Lost City's send_quest_complete play it from a
     * queued script: once no conversation or screen is open (a quest completed in a conversation's last step shows it
     * after the conversation closes, not to be closed with it), the quest scroll with its item drawn as the item, the
     * quest's jingle and "Congratulations! Quest complete!".
     */
    private showQuestComplete(questData: Quest): void {
        const scroll = questData.onComplete.questCompleteWidget;
        if (!scroll) {
            return;
        }

        this.modifyWidget(widgets.questReward, { childId: 2, text: questScrollTitle(questData, this) });
        this.modifyWidget(widgets.questReward, { childId: 8, text: questScrollPoints(questData) });
        const { rewardText: ofScroll = [] } = scroll;
        const rewardText = typeof ofScroll === 'function' ? ofScroll(this) : ofScroll;
        for (let i = 0; i < 5; i++) {
            this.modifyWidget(widgets.questReward, { childId: 9 + i, text: rewardText[i] ?? '' });
        }
        if (scroll.itemId !== undefined) {
            // The item as the item (if_setobject): its own recolours and retextures, which its bare model lacks
            this.outgoingPackets.setItemOnWidget(widgets.questReward, 3, scroll.itemId, scroll.modelZoom ?? 0);
        } else if (scroll.modelId) {
            this.outgoingPackets.updateWidgetModel1(widgets.questReward, 3, scroll.modelId);
            this.outgoingPackets.setWidgetModelRotationAndZoom(
                widgets.questReward,
                3,
                scroll.modelRotationX || 0,
                scroll.modelRotationY || 0,
                scroll.modelZoom || 0,
            );
        }
        // Every time: the client keeps where the last scroll's thing was moved to
        this.outgoingPackets.moveWidgetChild(widgets.questReward, 3, 0, scroll.modelDown ?? 0);
        this.interfaceState.openWidget(widgets.questReward, { slot: 'screen', multi: false });
        const jingle = scroll.jingle ?? jingleEvents.questComplete(random());
        if (jingle) {
            this.music.jingle(jingle);
        }
        this.sendMessage('Congratulations! Quest complete!');
    }

    /**
     * Sends the client the varps and varbits a quest derives from the player's progress in it (the state of the
     * objects it changes for this player alone). Quests whose state changes outside a stage change (a lever pulled,
     * stored in the quest's metadata) call this after the change.
     */
    public sendQuestVarps(quest: Quest | string): void {
        const questData = typeof quest === 'string' ? findQuest(quest) : quest;
        if (!questData?.varps) {
            return;
        }
        for (const value of questData.varps(this.getQuest(questData.id), this)) {
            if ('varbit' in value) {
                setVarbit(this, value.varbit, value.value);
            } else {
                this.outgoingPackets.updateClientConfig(value.varp, value.value);
            }
        }
    }

    /**
     * Modifies the specified widget using the provided options.
     * @param widgetId The widget id of the widget to modify.
     * @param options The options with which to modify the widget.
     */
    public modifyWidget(widgetId: number, options: { childId?: number; text?: string; hidden?: boolean; textColor?: number }): void {
        const { childId, text, hidden, textColor } = options;

        if (childId !== undefined) {
            if (text !== undefined) {
                this.outgoingPackets.updateWidgetString(widgetId, childId, text);
            }
            if (hidden !== undefined) {
                this.outgoingPackets.toggleWidgetVisibility(widgetId, childId, hidden);
            }
            if (textColor !== undefined) {
                const { r, g, b } = hexToRgb(textColor);
                this.outgoingPackets.updateWidgetColor(widgetId, childId, rgbTo16Bit(r, g, b));
            }
        }
    }

    /**
     * What a side tab holds, as content last set it: what a cutscene that hid the tabs puts back. The login's tabs, the
     * combat tab's attack styles and the spellbook all go through {@link setSidebarWidget}.
     */
    public sidebarWidget(sidebarId: number): number | null {
        return this.sidebarWidgets.get(sidebarId) ?? null;
    }

    /** Whether the player has a window before them, open or in a side tab, so that something in it can be clicked. */
    public hasBeforeThem(widgetId: number): boolean {
        const isInTab = [...this.sidebarWidgets].some(
            ([tab, held]) => (this.tabsForNow.has(tab) ? this.tabsForNow.get(tab) : held) === widgetId,
        );
        return isInTab || this.interfaceState.isOnScreen(widgetId);
    }

    /**
     * Has a side tab show another window for now, or with null none, without forgetting what it holds: {@link setSidebarWidget} with its
     * {@link sidebarWidget} puts that back.
     */
    public showInTabForNow(sidebarId: number, widgetId: number | null): void {
        this.tabsForNow.set(sidebarId, widgetId);
        this.outgoingPackets.sendTabWidget(sidebarId, widgetId);
    }

    /**
     * Sets the player's specified sidebar widget to the given widget id.
     * @param sidebarId The sidebar to change.
     * @param widgetId The widget to insert into the sidebar.
     */
    public setSidebarWidget(sidebarId: number, widgetId: number | null): void {
        this.sidebarWidgets.set(sidebarId, widgetId || null);
        this.tabsForNow.delete(sidebarId);
        this.outgoingPackets.sendTabWidget(sidebarId, widgetId || null);

        if (widgetId === widgets.questTab) {
            // Putting the quest tab back after another interface held the slot reloads it from the cache, which
            // drops the server's colours and any borrowed line's text
            this.updateQuestTab();
        }
    }

    /**
     * Plays the area's song, or the one the player chose, and remembers it (saved) as what they are listening to.
     * While something holds the music (a boss fight, a cutscene: see {@link PlayerMusic}) it is only remembered, and
     * plays when the hold is released.
     * @param songId The id of the song to play.
     */
    public playSong(songId: number): void {
        const songName = findMusicTrack(songId)?.songName ?? findSongById(songId)?.name;
        if (!songName) {
            logger.warn(`Music track not found for id ${songId}`);
            return;
        }

        this.savedMetadata['currentSongIdPlaying'] = songId;
        if (this.music.held) {
            return;
        }
        this.showNowPlaying(songName);
        this.music.play(songId);
    }

    /**
     * Writes a song's name under "Now playing" in the music tab.
     */
    public showNowPlaying(songName: string): void {
        this.modifyWidget(widgets.musicPlayerTab, {
            childId: 177,
            text: songName,
            textColor: colors.green,
        });
    }

    /**
     * Plays a sound for this specific player.
     * @param sound The sound effect: the 435's by number, a mod's by key.
     * @param volume The volume to play the sound at; defaults to 10 (max).
     * @param delay The delay after which to play the sound; defaults to 0 (no delay).
     */
    public playSound(sound: CacheRef, plays: number = 1, delay: number = 0): void {
        this.outgoingPackets.playSound(soundId(sound), plays, delay);
    }

    /**
     * Sends a message to the player via the chat-box.
     * @param messages The single message or array of lines to send to the player.
     * @param showDialogue Whether or not to show the message in a "Click to continue" dialogue.
     * @returns A Promise<void> that resolves when the player has clicked the "click to continue" button or
     * after their chat messages have been sent.
     */
    public async sendMessage(messages: string | string[], showDialogue?: boolean): Promise<boolean>;

    /**
     * Sends a message to the player via the chat-box (and the debug console if specified).
     * @param messages The single message or array of lines to send to the player.
     * @param options A list of options to provide for sending the message - includes values for `dialogue` and `console`
     * to enable sending the message as a dialogue message and/or adding the message to the debug console.
     * @returns A Promise<void> that resolves when the player has clicked the "click to continue" button or
     * after their chat messages have been sent.
     */
    public async sendMessage(messages: string | string[], options?: SendMessageOptions): Promise<boolean>;

    public async sendMessage(messages: string | string[], options?: boolean | SendMessageOptions): Promise<boolean> {
        if (!Array.isArray(messages)) {
            messages = [messages];
        }

        let showDialogue = false;
        let showInConsole = false;
        if (options) {
            if (typeof options === 'boolean') {
                showDialogue = true;
            } else {
                showDialogue = options.dialogue || false;
                showInConsole = options.console || false;
            }
        }

        if (!showDialogue) {
            messages.forEach(message => this.outgoingPackets.chatboxMessage(message));
        } else {
            for (let i = 0; i < messages.length; i++) {
                messages[i] = messages[i]?.trim() || '';
            }

            return await dialogue([this], [text => (messages as string[]).join(' ')]);
        }

        if (showInConsole) {
            messages.forEach(message => this.outgoingPackets.consoleMessage(message));
        }

        return true;
    }

    /**
     * Instantly teleports the player to the specified location. Returns false, and leaves them where they are, when
     * an encounter holding them keeps them from the tile.
     * @param newPosition The player's new position.
     * @param updateRegion Whether or not to sync the player's map region with their client. Defaults to true.
     */
    public teleport(newPosition: Position, updateRegion: boolean = true, withinArena: boolean = false): boolean {
        // An encounter the player may not leave refuses any teleport out of it: a spell, a ladder, a plugin's
        if (!this.lock.mayStandOn(newPosition)) {
            if (this.lock.leaveRefusal) {
                this.sendMessage(this.lock.leaveRefusal);
            }
            return false;
        }
        // A teleport the arena did not make takes the player out of it, to wherever the teleport goes
        if (!withinArena) {
            this._arena?.leave('teleport');
        }
        // Whatever the player was walking to or chasing is left behind, as an NPC's teleport leaves it
        // (Actor.teleport): a teleport mid-chase does not path back
        this.interaction.cancel();
        this.walkingQueue.clear();
        const originalPosition = this.position.copy();
        this.metadata.lastPosition = originalPosition;
        this.position = newPosition;
        this.isPutDown();
        this.metadata.teleporting = true;
        this.stepped(originalPosition, newPosition, true);

        // Without a new region the client keeps reading tiles against the one it has; a move that needs none must
        // not cancel one an earlier move this tick asked for
        if (updateRegion) {
            this.updateFlags.mapRegionUpdateRequired = true;
        }

        const oldChunk = activeWorld.chunkManager.getChunkForWorldPosition(originalPosition);
        const newChunk = activeWorld.chunkManager.getChunkForWorldPosition(newPosition);

        if (!oldChunk.equals(newChunk)) {
            oldChunk.removePlayer(this);
            newChunk.addPlayer(this);
            this.metadata.updateChunk = { newChunk, oldChunk };

            if (updateRegion) {
                this.actionPipeline.call('region_change', regionChangeActionFactory(this, originalPosition, newPosition, true));
            }
        }
        return true;
    }

    /**
     * Puts the player on a tile at once, as a teleport does, but reloads the map region only when the client's loaded
     * region does not comfortably hold the tile (the walking queue's rule) or the floor changes. A cutscene moves its
     * player this way: a region reload drops the client's cutscene camera, its spawned objects and its spot animations.
     */
    public jumpTo(position: Position, withinArena: boolean = false): void {
        const base = this.lastMapRegionUpdatePosition;
        const localX = position.x - base.chunkX * 8;
        const localY = position.y - base.chunkY * 8;
        const inRegion = position.level === this.position.level && localX >= 16 && localX <= 87 && localY >= 16 && localY <= 87;
        this.teleport(position, !inRegion, withinArena);
    }

    /**
     * Puts the player on a tile as {@link jumpTo} does, and has the clients show them there at once however near it is (Lost City's
     * `p_telejump`): any other teleport of a tile or two they walk.
     */
    public appearAt(position: Position): void {
        this.jumpTo(position);
        this.appearsAtOnce = true;
    }

    /**
     * Moves the player along a straight line to a tile, facing one way, as a jump or a knockback does: the client
     * glides them, and the server has them on the end tile at once. The glide ends `cycles` client cycles (30 to a
     * tick) from now and starts `startCycle` cycles from now (2004Scape's exactmove start and end cycles), so an
     * animation can play before the body moves. The glide starts where the player stands unless `from` says
     * otherwise: OSRS's exact move may start a tile or two off it, the client putting them there first.
     */
    public exactMove(
        to: Position,
        cycles: number,
        direction: 0 | 1 | 2 | 3,
        withinArena: boolean = false,
        startCycle: number = 0,
        from: Position = this.position,
    ): void {
        this.updateFlags.exactMove = {
            startX: from.x,
            startY: from.y,
            endX: to.x,
            endY: to.y,
            startCycle: Math.max(0, startCycle),
            endCycle: Math.max(startCycle + 1, cycles),
            direction,
        };
        this.jumpTo(to, withinArena);
    }

    /**
     * Puts on a stance a script chose (sync/stance.ts's `scriptedStance`), over the weapon's and an NPC form's, or
     * takes it off with null: the appearance is sent again either way.
     */
    public overrideStance(stance: readonly number[] | null): void {
        this.stanceOverride = stance ? [...stance] : null;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    /** Shows a number in place of the player's combat level, "(skill-N)", or with 0 the level again. */
    public showSkillTotal(total: number): void {
        if (this.skillTotal !== total) {
            this.skillTotal = total;
            this.updateFlags.appearanceUpdateRequired = true;
        }
    }

    /** Takes the player out of the picture where they stand, or puts them back in it: the appearance is sent again. */
    public setUnseen(unseen: boolean): void {
        this.unseen = unseen;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    /** Shows an item in the player's right hand, their weapon and shield hidden, or with null what they wield again. */
    public showInHand(itemId: number | null): void {
        this.shownInHand = itemId;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    /** The option in a place of the menu: the one shown there, or else the first that ever is, which has its own answer elsewhere. */
    public playerOptionAt(index: number): PlayerOption | undefined {
        const here = playerOptions.filter(option => option.index === index);
        return here.find(({ option }) => this.shownPlayerOptions.has(option)) ?? here[0];
    }

    /**
     * Gives the player an option on other players that is not there from login, or takes it away. Two places may give the same one, each
     * for itself (`by`): it is there for as long as either does.
     */
    public showPlayerOption(option: string, shown: boolean, by = option): void {
        const playerOption = playerOptions.find(({ option: name }) => name === option);
        if (!playerOption) {
            throw new Error(`There is no player option "${option}".`);
        }
        const givers = this.shownPlayerOptions.get(option) ?? new Set<string>();
        const wasShown = givers.size > 0;
        if (shown) {
            givers.add(by);
            this.shownPlayerOptions.set(option, givers);
        } else {
            givers.delete(by);
            if (givers.size === 0) {
                this.shownPlayerOptions.delete(option);
            }
        }
        if (wasShown !== givers.size > 0) {
            this.outgoingPackets.updatePlayerOption(shown ? option : null, playerOption.index, playerOption.placement);
        }
    }

    /**
     * Tells the area hooks that the player went from one tile to another: a walk step, a run step or a teleport.
     */
    public stepped(from: Position, to: Position, teleporting: boolean): void {
        if (from.equals(to)) {
            return;
        }
        if (actionHookMap.area_enter?.length) {
            this.actionPipeline.call('area_enter', this, from, to, teleporting);
        }
        if (actionHookMap.area_leave?.length) {
            this.actionPipeline.call('area_leave', this, from, to, teleporting);
        }
    }

    public removeFirstItem(item: number | string | Item): number {
        const slot = this.inventory.removeFirst(item);

        if (slot === -1) {
            return -1;
        }

        this.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, null);
        return slot;
    }

    public hasCoins(amount: number): number {
        return this.inventory.items.findIndex(item => item !== null && item.itemId === gameId('rs:coins') && item.amount >= amount);
    }

    public removeItem(slot: number): void {
        this.inventory.remove(slot);
        this.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, null);
    }

    public giveItem(item: number | Item | string): boolean {
        const addedItem = this.inventory.add(item);
        if (addedItem === null) {
            return false;
        }

        this.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, addedItem.slot, addedItem.item);
        return true;
    }

    public hasItemOnPerson(item: number | string | Item): boolean {
        return this.hasItemInInventory(item) || this.isItemEquipped(item);
    }

    /**
     * Updates the player's carry weight based off of their held items (inventory + equipment).
     * @param force Whether or not to force send an updated carry weight to the game client.
     */
    public updateCarryWeight(force: boolean = false): void {
        const oldWeight = this._carryWeight;
        this._carryWeight = Math.round(this.inventory.weight() + this.equipment.weight(true));

        if (oldWeight !== this._carryWeight || force) {
            this.outgoingPackets.updateCarryWeight(this._carryWeight);
        }
    }

    /**
     * Updates a player's client settings based off of which setting button they've clicked.
     * @param buttonId The ID of the setting button.
     * @TODO refactor to better match the 400+ widget system
     */
    public settingChanged(buttonId: number): void {
        const settingsMappings = {
            0: { setting: 'runEnabled', value: !this.settings['runEnabled'] },
            1: { setting: 'chatEffectsEnabled', value: !this.settings['chatEffectsEnabled'] },
            2: { setting: 'splitPrivateChatEnabled', value: !this.settings['splitPrivateChatEnabled'] },
            3: { setting: 'twoMouseButtonsEnabled', value: !this.settings['twoMouseButtonsEnabled'] },
            4: { setting: 'acceptAidEnabled', value: !this.settings['acceptAidEnabled'] },
            // 6 is unknown, might not even exist
            7: { setting: 'screenBrightness', value: 1 },
            8: { setting: 'screenBrightness', value: 2 },
            9: { setting: 'screenBrightness', value: 3 },
            10: { setting: 'screenBrightness', value: 4 },
            11: { setting: 'musicVolume', value: 4 },
            12: { setting: 'musicVolume', value: 3 },
            13: { setting: 'musicVolume', value: 2 },
            14: { setting: 'musicVolume', value: 1 },
            15: { setting: 'musicVolume', value: 0 },
            16: { setting: 'soundEffectVolume', value: 4 },
            17: { setting: 'soundEffectVolume', value: 3 },
            18: { setting: 'soundEffectVolume', value: 2 },
            19: { setting: 'soundEffectVolume', value: 1 },
            20: { setting: 'soundEffectVolume', value: 0 },
            29: { setting: 'areaEffectVolume', value: 4 },
            30: { setting: 'areaEffectVolume', value: 3 },
            31: { setting: 'areaEffectVolume', value: 2 },
            32: { setting: 'areaEffectVolume', value: 1 },
            33: { setting: 'areaEffectVolume', value: 0 },
            // 150: {setting: 'autoRetaliateEnabled', value: true},
            // 151: {setting: 'autoRetaliateEnabled', value: false}
        };

        if (!settingsMappings[buttonId]) {
            return;
        }

        const config = settingsMappings[buttonId];
        if (config.setting === 'runEnabled' && config.value && this._runEnergy < LEAST_RUN_ENERGY) {
            // Out of breath: the client lit the button, so it has to be put out again. On film: video kovUX7iTHIw, 30 August
            // 2007, at 2:34, and the line alone in 91eqk3Lu_Qw, 20 August 2006, at 0:00; OSRS has the same words
            this.outgoingPackets.updateClientConfig(widgetScripts.runMode, 0);
            this.sendMessage(`You don't have enough energy left to run!`);
            return;
        }
        const before = this.settings[config.setting];
        this.settings[config.setting] = config.value;
        if (config.setting === 'musicVolume') {
            this.music.volumeChanged(before);
        }
    }

    /**
     * Updates the player's combat bonuses based off of their equipped items.
     */
    public updateBonuses(): void {
        this.clearBonuses();

        for (const item of this._equipment.items) {
            if (item === null) {
                continue;
            }

            this.addBonuses(item);
        }
    }

    public sendLogMessage(message: string, isConsole: boolean): void {
        if (isConsole) {
            this.outgoingPackets.consoleMessage(message);
        } else {
            this.outgoingPackets.chatboxMessage(message);
        }
    }

    public sendCommandList(commands: PlayerCommandActionHook[]): void {
        if (!commands || commands.length === 0) {
            return;
        }

        for (const command of commands) {
            let strCmd: string;
            if (Array.isArray(command.commands)) {
                strCmd = command.commands.join('|');
            } else {
                strCmd = command.commands;
            }
            let strHelp: string = '';
            if (command.args) {
                for (const arg of command.args) {
                    if (arg.defaultValue !== undefined) {
                        strHelp = `${strHelp} \\<${arg.name} = ${arg.defaultValue}>`;
                    } else {
                        strHelp = `${strHelp} \\<${arg.name}>`;
                    }
                }
            }
            this.outgoingPackets.sendConsoleCommand(strCmd, strHelp);
        }
    }

    public isItemEquipped(item: number | Item | string): boolean {
        if (typeof item === 'string') {
            const known = findItem(item);
            if (!known) {
                return false;
            }
            item = known.gameId;
        }
        return this._equipment.has(item);
    }

    /**
     * Makes the player say the text over their head and in the chatboxes of those around, as a script's `say`
     * does: a special's shout, a line a quest puts in their mouth.
     */
    public forceChat(text: string): void {
        this.updateFlags.addChatMessage({ color: 0, effects: 0, data: chatHuffman(filestore).encodeChat(text) });
    }

    public getEquippedItem(equipmentSlot: EquipmentSlot): Item | null {
        return this.equipment.items[equipmentIndex(equipmentSlot)] || null;
    }

    /**
     * Check if a player can equip an item
     * @param item either an ItemDetails instance or the string id of the item to be checked
     * @return {equipable: boolean, missingRequirements: string[]} equipable is false if for any reason the item can not
     * be equipped, if it can not be equipped, a list of reasons are attached as the missingRequirements array
     *
     * defaults to equipable=true if the item string id does not exist
     */
    public canEquipItem(item: ItemDetails | string): { equipable: boolean; missingRequirements?: string[] } {
        if (typeof item === 'string') {
            item = itemMap[item];
            if (!item) {
                return { equipable: true };
            }
        }
        if (itemFamilies.isBroken(item.gameId)) {
            // A broken Barrows piece cannot be worn until it is repaired.
            return { equipable: false, missingRequirements: ['This item is broken; it needs repairing before it can be worn.'] };
        }
        // Content's own rules first (another god's cape and staff); then the item's levels and quests
        const missingRequirements: string[] = equipRefusals(this, item);
        const requirements = item.equipmentData?.requirements;
        if (!requirements) return { equipable: missingRequirements.length === 0, missingRequirements };

        const levels = requirements.skills ?? {};
        // By the real level, as Lost City 377's stat_base: a potion lends no gear, and a curse takes none away
        if (Object.entries(levels).some(([skill, level]) => !this.skills.hasLevel(skill as SkillName, level, true))) {
            missingRequirements.push(...levelRefusal(item.key, levels));
        }
        missingRequirements.push(
            ...Object.entries(requirements.quests || {})
                .filter(([quest, stage]) => !this.hasQuestRequirement(quest, stage))
                .map(
                    ([quest]) =>
                        `You must progress further in the ${quest.replace(/^([a-z]+:)/gm, '').replace(/_/g, ' ')} quest to equip this item.`,
                ),
        );

        return { equipable: missingRequirements.length === 0, missingRequirements: missingRequirements };
    }

    public equipItem(itemId: number, itemSlot: number, slot: EquipmentSlot | number): boolean {
        const itemToEquip = getItemFromContainer(itemId, itemSlot, this.inventory);

        if (!itemToEquip) {
            // The specified item was not found in the specified slot.
            return false;
        }

        let slotIndex: number;
        if (typeof slot === 'number') {
            slotIndex = slot;
            slot = getEquipmentSlot(slotIndex);
        } else {
            slotIndex = equipmentIndex(slot);
        }

        const itemToUnequip = this.equipment.items[slotIndex];
        let shouldUnequipOffHand = false;
        let shouldUnequipMainHand = false;
        const itemDetails = findItem(itemId);

        if (!itemDetails || !itemDetails.equipmentData || !itemDetails.equipmentData.equipmentSlot) {
            this.sendMessage('Nothing interesting happens.');
            reportUnhandled(this, { kind: 'item', target: itemKey(itemId), name: itemName(itemId), option: 'equip' });
            return false;
        }

        const equippable = this.canEquipItem(itemDetails);
        if (!equippable.equipable) {
            if (equippable.missingRequirements) {
                equippable.missingRequirements.forEach(async s => this.sendMessage(s));
            }
            return false;
        }

        if (itemDetails && itemDetails.equipmentData) {
            if (itemDetails.equipmentData.equipmentType === 'two_handed') {
                shouldUnequipOffHand = true;
            }

            const mainHandEquipped = this.getEquippedItem('main_hand');

            if (slot === 'off_hand' && mainHandEquipped) {
                const mainHandItemData = findItem(mainHandEquipped.itemId);

                if (mainHandItemData && mainHandItemData.equipmentData && mainHandItemData.equipmentData.equipmentType === 'two_handed') {
                    shouldUnequipMainHand = true;
                }
            }
        }

        if (itemToUnequip) {
            if (shouldUnequipOffHand && !this.unequipItem('off_hand', false)) {
                return false;
            }

            if (shouldUnequipMainHand && !this.unequipItem('main_hand', false)) {
                return false;
            }

            this.equipmentEvent(itemToUnequip.itemId, 'unequip', slot);

            this.equipment.remove(slotIndex, false);
            this.inventory.remove(itemSlot, false);

            this.equipment.set(slotIndex, itemToEquip);
            this.inventory.set(itemSlot, itemToUnequip);
        } else {
            this.equipment.set(slotIndex, itemToEquip);
            this.inventory.remove(itemSlot);

            if (shouldUnequipOffHand) {
                this.unequipItem('off_hand');
            }

            if (shouldUnequipMainHand) {
                this.unequipItem('main_hand');
            }
        }

        this.equipmentEvent(itemId, 'equip', slot);
        this.equipmentChanged();
        return true;
    }

    /**
     * Tells content an item was put on or taken off, typed so a hook's event filter always matches what is sent.
     */
    public equipmentEvent(itemId: number, eventType: EquipmentChangeType, slot?: EquipmentSlot): Promise<void> {
        return this.actionPipeline.call('equipment_change', this, itemId, eventType, slot);
    }

    public equipmentChanged(): void {
        this.updateBonuses();

        // @TODO change packets to only update modified container slots
        this.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, this.inventory);
        this.outgoingPackets.sendUpdateAllWidgetItems(widgets.equipment, this.equipment);

        if (this.interfaceState.widgetOpen('screen', widgets.equipmentStats.widgetId)) {
            this.outgoingPackets.sendUpdateAllWidgetItems(widgets.equipmentStats, this.equipment);
            this.syncBonuses();
        }

        this.updateFlags.appearanceUpdateRequired = true;
    }

    public syncBonuses(): void {
        [
            { id: 108, text: 'Stab', value: this.bonuses.offensive.stab },
            { id: 109, text: 'Slash', value: this.bonuses.offensive.slash },
            { id: 110, text: 'Crush', value: this.bonuses.offensive.crush },
            { id: 111, text: 'Magic', value: this.bonuses.offensive.magic },
            { id: 112, text: 'Range', value: this.bonuses.offensive.ranged },
            { id: 113, text: 'Stab', value: this.bonuses.defensive.stab },
            { id: 114, text: 'Slash', value: this.bonuses.defensive.slash },
            { id: 115, text: 'Crush', value: this.bonuses.defensive.crush },
            { id: 116, text: 'Magic', value: this.bonuses.defensive.magic },
            { id: 117, text: 'Range', value: this.bonuses.defensive.ranged },
            { id: 119, text: 'Strength', value: this.bonuses.skill.strength },
            { id: 120, text: 'Prayer', value: this.bonuses.skill.prayer },
        ].forEach(({ id, text, value = 0 }) =>
            this.modifyWidget(widgets.equipmentStats.widgetId, {
                childId: id,
                text: `${text}: ${value > 0 ? `+${value}` : value}`,
            }),
        );
    }

    public unequipItem(slot: EquipmentSlot | number, updateRequired: boolean = true): boolean {
        const inventorySlot = this.inventory.getFirstOpenSlot();
        if (inventorySlot === -1) {
            // On film: videos DwzDt3yw6k4, 28 November 2006, at 0:41, and 78BFTtWOKqU, 24 June 2006, at 6:03
            this.sendMessage(`You don't have enough free inventory space to do that.`);
            return false;
        }

        let slotIndex: number;
        if (typeof slot === 'number') {
            slotIndex = slot;
            slot = getEquipmentSlot(slotIndex);
        } else {
            slotIndex = equipmentIndex(slot);
        }

        const itemInSlot = this.equipment.items[slotIndex];

        if (!itemInSlot) {
            return true;
        }

        this.equipmentEvent(itemInSlot.itemId, 'unequip', slot);

        this.equipment.remove(slotIndex);
        this.inventory.set(inventorySlot, itemInSlot);
        if (updateRequired) {
            this.equipmentChanged();
        }
        return true;
    }

    /**
     * Transform's the player's appearance into the specified NPC.
     * @param npc The NPC to copy the appearance of, or null to reset.
     */
    public transformInto(npc: NpcDetails | string | number | null): void {
        if (!npc) {
            delete this.savedMetadata.npcTransformation;
            this.updateFlags.appearanceUpdateRequired = true;
            return;
        }

        if (typeof npc !== 'number') {
            if (typeof npc === 'string') {
                if (npc.indexOf(':') !== -1) {
                    // A config key (npcIdMap goes the other way, from id to key)
                    npc = findNpc(npc)?.gameId as number;
                } else {
                    npc = parseInt(npc, 10);
                }
            } else {
                npc = npc.gameId;
            }
        }

        if (!npc) {
            logger.error(`NPC not found.`);
            return;
        }

        this.savedMetadata.npcTransformation = npc;
        this.updateFlags.appearanceUpdateRequired = true;
    }

    /**
     * Returns the morphed NPC details for a specific player based on his client settings: none for one that has no other forms, and none
     * while this player is shown nobody there
     * @param originalNpc
     */
    public getMorphedNpcDetails(originalNpc: Npc) {
        if (!originalNpc.childrenIds) {
            return null;
        }

        let morphIndex: number;
        if (originalNpc.varbitId !== -1) {
            morphIndex = getVarbitMorphIndex(originalNpc.varbitId, this.metadata.configs);
        } else if (originalNpc.settingId !== -1) {
            morphIndex =
                this.metadata.configs && this.metadata.configs[originalNpc.settingId] ? this.metadata.configs[originalNpc.settingId] : 0;
        } else {
            logger.warn(
                `Tried to fetch a child NPC index, but but no varbitId or settingId were found in the NPC details. NPC: ${originalNpc.id}, childrenIDs: ${originalNpc.childrenIds}`,
            );
            return null;
        }

        const form = originalNpc.childrenIds[morphIndex];
        return isForm(form) ? findNpc(form) : null;
    }

    public equals(player: Player): boolean {
        return this.worldIndex === player.worldIndex && this.username === player.username && this.clientUuid === player.clientUuid;
    }

    /**
     * Whether it is the same person, though they may have logged in again since: every login has a slot in the world and an object of its
     * own, so what is kept of a player longer than that (whose a thing on the ground is) must be asked so.
     */
    public isSamePerson(player: Player): boolean {
        return this.username === player.username;
    }

    private inventoryUpdated(event: ContainerUpdateEvent): void {
        if (event.type === 'CLEAR_ALL' || event.type === 'SET_ALL' || event.type === 'SWAP') {
            this.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, this.inventory);
        } else if (event.type === 'ADD') {
            if (event.slot !== undefined && event.item !== undefined) {
                this.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, event.slot, event.item);
            } else {
                logger.error(`Inventory update event was missing slot or item.`, event);
            }
        } else if (event.type === 'SET' || event.type === 'REMOVE' || event.type === 'UPDATE_AMOUNT') {
            // A stack that changed size, or a slot emptied: the client is shown the slot as it is now
            if (event.slot !== undefined) {
                this.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, event.slot, this.inventory.items[event.slot] ?? null);
            }
        }
        this.updateCarryWeight();
    }

    /**
     * Tells the client what has changed on every floor of a map but the one the player is on, all of it at once: seen from below, a house would else have
     * its upper rooms as the game's map has them. OSRS does so in the tick after such a map (rsprox 2742 to 2752, eight houses). The client takes a
     * change to be on the plane it last had the player on, so it is told they are on each, and at last where they are.
     */
    private tellOtherFloors(map: ComposedMap): void {
        for (let level = 0; level < LEVELS; level++) {
            if (level !== this.position.level) {
                this.outgoingPackets.placeSelfOn(level);
                this.sendChunkUpdates(map.cornersOn(level).map(corner => activeWorld.chunkManager.getChunkForWorldPosition(corner)));
            }
        }
        this.outgoingPackets.placeSelfOn(this.position.level);
    }

    /**
     * Sends chunk updates to notify the client of added & removed location objects
     * @param chunks The chunks to update.
     */
    private sendChunkUpdates(chunks: Chunk[]): void {
        const instance = this.instance;

        if (!instance) {
            logger.error(`Player ${this.username} tried to send chunk updates without an instance.`);
            return;
        }

        chunks.forEach(chunk => {
            this.outgoingPackets.clearChunk(chunk);

            const chunkUpdateItems: ChunkUpdateItem[] = [];

            const chunkModifications = instance.getInstancedChunk(chunk.position.x, chunk.position.y, chunk.position.level) || null;
            const personalChunkModifications =
                this.personalInstance?.getInstancedChunk(chunk.position.x, chunk.position.y, chunk.position.level) || null;

            this.findChunkUpdates(chunkModifications?.mods, chunkUpdateItems);
            this.findChunkUpdates(personalChunkModifications?.mods, chunkUpdateItems);

            if (chunkUpdateItems.length !== 0) {
                this.outgoingPackets.updateChunk(chunk, chunkUpdateItems);
            }
        });
    }

    private findChunkUpdates(chunkMods: Map<string, TileModifications>, chunkUpdateItems: ChunkUpdateItem[]): void {
        if (!chunkMods) {
            return;
        }

        Array.from(chunkMods.values()).forEach(worldMods => {
            worldMods.hiddenObjects?.forEach(object => chunkUpdateItems.push({ object, type: 'REMOVE' }));

            worldMods.spawnedObjects?.forEach(object => chunkUpdateItems.push({ object, type: 'ADD' }));

            worldMods.worldItems?.forEach(worldItem => {
                if (!worldItem.owner || worldItem.owner.isSamePerson(this)) {
                    chunkUpdateItems.push({ worldItem, type: 'ADD' });
                }
            });
        });
    }

    /**
     * Updates the player's quest tab progress.
     */
    /**
     * Sends the quest tab's server-side state: the quest point total, each quest line's colour, and the text of the
     * lines that quests borrow.
     */
    private updateQuestTab(): void {
        this.outgoingPackets.updateClientConfig(widgetScripts.questPoints, this.getQuestPoints());

        if (!questMap) {
            return;
        }
        Object.keys(questMap).forEach(questKey => {
            const questData = questMap[questKey];
            const playerQuest = this.quests.find(quest => quest.questId === questData.id);

            let color: number;

            if (playerQuest?.complete || playerQuest?.progress === 'complete') {
                // Quest complete, regardless of progress
                color = colors.green;
            } else if ((playerQuest?.progress || 0) > 0) {
                // Quest in progress, not yet complete but progress is greater than 0
                color = colors.yellow;
            } else {
                // Everything else failed, so quest hasn't been started yet
                color = colors.red;
            }

            // A miniquest has no line to colour
            if (questData.questTabId !== undefined) {
                this.modifyWidget(widgets.questTab, {
                    childId: questData.questTabId,
                    textColor: color,
                    ...(questData.questTabText !== undefined ? { text: questData.questTabText } : {}),
                });
            }

            // Quest varps are not saved: each is worked out again from the saved progress.
            if (playerQuest) {
                this.sendQuestVarps(questData);
            }
        });
    }

    /** Has a song to be listening to, and plays it for a player who chooses their own. */
    private startSong(): void {
        if (!this.savedMetadata['currentSongIdPlaying']) {
            this.savedMetadata['currentSongIdPlaying'] = findSongIdAt(this.position);
        }

        if (this.settings.musicPlayerMode === MusicPlayerMode.MANUAL) {
            this.playSong(this.savedMetadata['currentSongIdPlaying']);
        }
    }

    /**
     * Updates the player's music tab progress.
     */
    private updateMusicTab(): void {
        Object.keys(musicRegions).forEach(key => {
            const musicData = musicRegions[key];
            let color = colors.red;

            if (this.musicTracks.includes(musicData.songId)) {
                color = colors.green;
            }

            this.modifyWidget(widgets.musicPlayerTab, { childId: musicData.musicTabButtonId, textColor: color });
        });
    }

    private addBonuses(item: Item): void {
        const itemData = findItem(item.itemId);

        if (!itemData || !itemData.equipmentData) {
            return;
        }

        const offensiveBonuses = itemData.equipmentData.offensiveBonuses;
        const defensiveBonuses = itemData.equipmentData.defensiveBonuses;
        const skillBonuses = itemData.equipmentData.skillBonuses;

        if (offensiveBonuses) {
            ['speed', 'stab', 'slash', 'crush', 'magic', 'ranged'].forEach(
                bonus => (this.bonuses.offensive[bonus] += !offensiveBonuses[bonus] ? 0 : offensiveBonuses[bonus]),
            );
        }

        if (defensiveBonuses) {
            ['stab', 'slash', 'crush', 'magic', 'ranged'].forEach(
                bonus => (this.bonuses.defensive[bonus] += !defensiveBonuses[bonus] ? 0 : defensiveBonuses[bonus]),
            );
        }

        if (skillBonuses) {
            ['strength', 'prayer', 'ranged_strength', 'magic_damage'].forEach(
                bonus => (this.bonuses.skill[bonus] += !skillBonuses[bonus] ? 0 : skillBonuses[bonus]),
            );
        }
    }

    private loadSaveData(): void {
        const playerSave = loadPlayerSave(this.username);
        const firstTimePlayer = playerSave === null;
        if (firstTimePlayer && playerExists(this.username)) {
            throw new Error(`${this.username} has a save that cannot be read: nobody new is made in its place.`);
        }
        this.firstTimePlayer = firstTimePlayer;

        if (!firstTimePlayer) {
            const items = readSaveItems(playerSave, itemIdentity);
            for (const lost of items.unmapped) {
                logger.warn(
                    `${this.username}: ${lost.from} slot ${lost.slot} holds ${JSON.stringify(lost.saved)}: ${lost.reason}; kept in ${UNMAPPED}.`,
                );
            }
            this.savedMetadata = items.savedMetadata;
            if (typeof playerSave.runEnergy === 'number') {
                this._runEnergy = Math.max(0, Math.min(FULL_RUN_ENERGY, playerSave.runEnergy));
            }

            // Existing player logging in
            this.position = new Position(playerSave.position.x, playerSave.position.y, playerSave.position.level);
            if (items.inventory.length !== 0) {
                this.inventory.setAll(items.inventory);
            }
            if (items.bank.length !== 0) {
                this.bank.setAll(items.bank);
            }
            if (items.equipment.length !== 0) {
                this.equipment.setAll(items.equipment);
            }
            if (playerSave.skills && playerSave.skills.length !== 0) {
                this.skills.values = playerSave.skills;
            }
            this._appearance = playerSave.appearance;
            this._settings = loadSettings(playerSave);
            this.social.restore(loadSocial(playerSave));
            this._rights = playerSave.rights || Rights.USER;

            const lastLogin = playerSave.lastLogin?.date;
            if (!lastLogin) {
                this._loginDate = new Date();
            } else {
                this._loginDate = new Date(lastLogin);
            }

            if (playerSave.questList) {
                this.quests = playerSave.questList;
            }
            if (playerSave.musicTracks) {
                this.musicTracks = [...new Set([...SONGS_FROM_THE_START, ...playerSave.musicTracks])];
            }
            if (playerSave.achievements) {
                this.achievements = playerSave.achievements;
            }

            this._lastAddress = playerSave.lastLogin?.address || (this._socket?.address() as AddressInfo)?.address || '127.0.0.1';
        } else {
            // Brand new player logging in: to Tutorial Island with nothing when that is on, else where and with what the
            // new-player config says, else Lumbridge with nothing
            const kit = startsOnTutorialIsland(serverConfig) ? TUTORIAL_ISLAND_KIT : newPlayerKit;
            this.position = kit.position ? new Position(kit.position.x, kit.position.y, kit.position.level) : new Position(3231, 3239);
            this.inventory.setAll(kit.inventory.map(item => ({ ...item })));
            this.bank.setAll(kit.bank.map(item => ({ ...item })));
            for (const { index, itemId, amount } of kit.equipment) {
                this.equipment.set(index, { itemId, amount });
            }
            for (const [skill, level] of Object.entries(kit.skills)) {
                this.skills.setLevel(skill as SkillName, level!);
                this.skills.setExp(skill as SkillName, this.skills.getExpForLevel(level!));
            }
            this._appearance = defaultAppearance();
            this._rights = Rights.USER;
            this.savedMetadata = {};
        }

        if (!this._settings) {
            this._settings = defaultSettings();
        }
    }

    public get socket(): Socket {
        return this._socket;
    }

    public get inCipher(): Isaac {
        return this._inCipher;
    }

    public get outCipher(): Isaac {
        return this._outCipher;
    }

    public get outgoingPackets(): OutboundPacketHandler {
        return this._outgoingPackets;
    }

    /** Whether this login created the account: there was no save for the name. */
    public get newAccount(): boolean {
        return this.firstTimePlayer;
    }

    public get loginDate(): Date {
        return this._loginDate;
    }

    public get lastAddress(): string {
        return this._lastAddress;
    }

    public get rights(): Rights {
        return this._rights;
    }

    public get appearance(): Appearance {
        return this._appearance;
    }

    public set appearance(value: Appearance) {
        this._appearance = value;
    }

    public get equipment(): ItemContainer {
        return this._equipment;
    }

    public get carryWeight(): number {
        return this._carryWeight;
    }

    public get settings(): PlayerSettings {
        return this._settings;
    }

    public get nearbyChunks(): Chunk[] {
        return this._nearbyChunks;
    }

    public get instance(): WorldInstance {
        return super.instance;
    }

    public set instance(value: WorldInstance | null) {
        if (this.instance?.instanceId) {
            this.instance.removePlayer(this);
        }

        if (value) {
            value.addPlayer(this);
        }

        this.vacate();
        this._instance = value;
        this.occupy();
    }

    /** A player walks through NPCs and players, and is stopped only by the NPCs that block everyone. */
    public get stoppedByFlags(): number {
        return BLOCKS_PLAYERS;
    }

    /** A player marks its tile for NPCs, which do not step onto it, as 2004Scape's players do (blockwalk npc). */
    protected get occupancyFlags(): number {
        return OCCUPIED_BY_ACTOR;
    }
}
