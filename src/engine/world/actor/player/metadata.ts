import type { Chunk } from '@engine/world/map/chunk';
import type { Position } from '@engine/world/position';
import type { PrayerState } from '@plugins/combat/prayer/prayers';
import type { LandscapeObject } from '@runejs/filestore';
import type { Subject, Subscription } from 'rxjs';

/**
 * The definition of the metadata directly available on a {@link Player}.
 *
 * This is a subset of the metadata available on an {@link Actor}. See {@link ActorMetadata} for more information.
 *
 * You cannot guarantee that all of these properties will be present on an actor,
 * so you should always check for their existence before using them.
 *
 * @author jameskmonger
 */
export type PlayerMetadata = {
    /**
     * The version a release client reported after logging in; absent for a development client.
     */
    clientRelease: number;
    /** The tick worn degrading items (Barrows) last lost a point; see degrading.plugin.ts. */
    lastDegradeTick: number;
    /** The feature bits the client reported after logging in; see client-features.ts. */
    clientFeatures: number;
    /** Set once the client has had its chance to report what it can take (see item-definitions.plugin.ts). */
    clientReportChecked: boolean;
    /** Set once a client that cannot show quest items has been told to update. */
    turnedAwayForItems: boolean;
    /** The reference-table CRC of every archive in the client's cache, as its login block said; see client-cache.ts. */
    clientCacheCrcs: number[];

    /**
     * The player's client configuration options (varps).
     */
    configs: number[];

    /**
     * The player's current and previous chunks.
     */
    updateChunk: {
        oldChunk: Chunk;
        newChunk: Chunk;
    };

    /**
     * The player's last position before teleporting.
     */
    lastPosition: Position;

    /**
     * Used to prevent the `object_interaction` pipe from running.
     *
     * TODO (jameskmonger) We should probably deprecate this, it seems like it's already been
     *          replaced by the `busy` property which is itself deprecated. This is only
     *          used in Goblin Diplomacy.
     */
    blockObjectInteractions: boolean;

    /**
     * The player's currently open shop.
     */
    lastOpenedShopKey: string;

    /**
     * Where the player is in making a canoe: the station they are at (an index into the river's stations) and,
     * once shaped, which canoe. Cleared when the canoe sinks at its destination.
     */
    canoe: {
        station: number;
        type?: number;
    };

    /**
     * A subscription to the player's "widget closed" events.
     *
     * Used to remove a player from a shop when they close the shop's widget.
     */
    shopCloseListener: Subscription;

    /**
     * Allows listening to a player clicking on the tab at the specified index.
     *
     * The `event` property is a `Subject` that will emit a `boolean` value when the player clicks on the tab.
     *
     * TODO (jameskmonger) This is only used in Goblin Diplomacy. It is only present when the player is taking part
     *                  in Goblin Displomacy.
     */
    tabClickEvent: {
        tabIndex: number;
        event: Subject<boolean>;
    };

    /**
     * Used to process dialogue trees.
     */
    dialogueIndices: Record<string, number>;

    /**
     * The player's current dialogue tree.
     *
     * This is a `ParsedDialogueTree` type, but that type is not exported.
     */
    dialogueTree: any;

    /**
     * A list of custom landscape objects that have been spawned by the player.
     *
     * Initialised by, and used by, the `spawn-scenery` command.
     */
    spawnedScenery: LandscapeObject[];

    /**
     * The last custom landscape object that was spawned by the player.
     *
     * Used to provide `undo` functionality to the `spawn-scenery` command.
     */
    lastSpawnedScenery: LandscapeObject;

    /**
     * The world tick on which the player last lit a fire.
     *
     * Used to prevent the player from lighting fires too quickly.
     */
    lastFireTick: number;

    /**
     * The ID of the player's currently open skill guide.
     */
    activeSkillGuide: number;

    /**
     * What the player is praying and how far the drain has run. Owned by the prayer plugin.
     */
    prayers: PrayerState;

    /**
     * Whether the wielded weapon's special attack is armed for the next swing. Owned by the combat plugins.
     */
    specialArmed: boolean;

    /**
     * The tick an antifire potion's resistance to dragonfire runs out. Owned by the combat plugins.
     */
    antifireUntil: number;

    /**
     * Whether or not the player is casting a spell that immobilizes them.
     * Different from the base Actor class's teleport metadata property. A use
     * case for this is to prevent the player from teleporting multiple times
     * before the teleport animation finishes (it takes a few ticks).
     */
};
