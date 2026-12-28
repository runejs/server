import type { Socket } from 'net';
import { xteaRegions } from '@engine/config/config-handler';
import { Packet, PacketType } from '@engine/net/packet';
import { nextMessageNumber } from '@engine/net/private-message-number';
import { keyedMapSquares } from '@engine/net/region-keys';
import type { SocialPlayer } from '@engine/social/social';
import { stringToLong } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import type { WorldItem } from '@engine/world/items/world-item';
import type { Chunk, ChunkUpdateItem } from '@engine/world/map/chunk';
import { LEVELS, type MapOfPieces, PIECE } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { FARTHEST_HEARD, LATEST_BEGUN } from '@engine/world/sound/placed-sound';
import { ByteBuffer, logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { serverConfig } from '@server/game/game-server';

/** How many tiles each way the map is that a client has at a time. */
const CLIENT_MAP_SIZE = 104;
/** The pieces of eight tiles the client holds each way, and how many of them lie before the player's own. */
const PIECES_SENT = CLIENT_MAP_SIZE / PIECE;
const PIECES_BEFORE = 6;

/** The definition packet's type byte. */
const DEFINITION_TYPES = { item: 0 } as const;

/**
 * How the client draws the minimap: as usual, drawn but not clickable, or blacked out as during a cutscene.
 */
export enum MinimapState {
    NORMAL = 0,
    UNCLICKABLE = 1,
    BLACK = 2,
}

/**
 * The packets that mean nothing to a client that gets them later: a sound, a flight, a line of chat (lost, as in the game); and those counted
 * from the map it had, which it is sent anew with everything on it.
 */
const OF_THE_MOMENT: ReadonlySet<number> = new Set([
    // Jingles and sounds; projectiles and graphics
    ...[40, 131, 9, 1, 202],
    // Private messages, chat, the console
    ...[51, 71, 82, 83, 85],
    // Maps, chunks, ground items and objects, and the tile they are counted from
    ...[23, 166, 63, 64, 175, 74, 241, 143, 49, 254],
    // The camera's places and shakes; the blinking of a tab; the logout
    ...[253, 234, 255, 88, 181],
]);

/** The sounds the log has already told of, that asked for more than the packet of a sound at a tile can hold. */
const soundsBeyond = new Set<number>();

/** The client is told of a pile on the ground in two bytes: a larger one is shown as large as they go (Lost City 377, ObjAddEncoder.ts), and picked up whole. */
const MOST_SHOWN = 0xffff;
const shownAmount = ({ amount }: WorldItem): number => Math.min(amount, MOST_SHOWN);

/**
 * A helper class for sending various network packets back to the game client.
 */
export class OutboundPacketHandler {
    private readonly player: Player;
    private socket: Socket;
    private updatingQueue: Buffer[];
    private packetQueue: Buffer[];
    /** The map of pieces the client was sent last; none when it has the world's own. */
    private piecesSent: MapOfPieces | null = null;
    /** Whether a map went to a connection that was gone: the client that comes back has the one from before it, and may pass over the next. */
    private mapMissed = false;

    public constructor(player: Player) {
        this.updatingQueue = [];
        this.packetQueue = [];
        this.player = player;
        this.socket = player.socket;
    }

    /**
     * Writes to a new connection from now on, for a player who reconnected. Of what was queued since the old one went, the client
     * is told what lasts (a window, a tab, a hint), in its order, and nothing of what only had its moment.
     */
    public attach(socket: Socket): void {
        this.socket = socket;
        this.packetQueue = this.packetQueue.filter(([opcode]) => !OF_THE_MOMENT.has(opcode));
        this.updatingQueue = [];
    }

    public resetCamera(): void {
        this.queue(new Packet(7));
    }

    /**
     * Shakes the camera along one axis (0 east-west, 1 height, 2 north-south, 3 yaw, 4 pitch) until the camera is
     * reset. Any other axis crashes the client into a logout.
     */
    public shakeCamera(axis: 0 | 1 | 2 | 3 | 4, jitter: number, amplitude: number, frequency: number): void {
        const packet = new Packet(255);
        packet.put(axis);
        packet.put(jitter);
        packet.put(amplitude);
        packet.put(frequency);
        this.queue(packet);
    }

    /** Puts the crossed swords of a multi-way area in the corner of the game view, or takes them away. */
    public showMultiCombatSign(shown: boolean): void {
        const packet = new Packet(48);
        packet.put(shown ? 1 : 0);
        this.queue(packet);
    }

    public setMinimapState(state: MinimapState): void {
        const packet = new Packet(235);
        packet.put(state);
        this.queue(packet);
    }

    public snapCameraTo(position: Position, height: number, speed: number, acceleration: number): void {
        const packet = new Packet(253);
        this.putCameraPosition(packet, position, height, speed, acceleration);
        this.queue(packet);
    }

    public turnCameraTowards(position: Position, height: number, speed: number, acceleration: number): void {
        const packet = new Packet(234);
        this.putCameraPosition(packet, position, height, speed, acceleration);
        this.queue(packet);
    }

    public updateSocialSettings(): void {
        const packet = new Packet(196);
        packet.put(this.player.settings.publicChatMode || 0);
        packet.put(this.player.social.chatMode);
        packet.put(this.player.settings.tradeMode || 0);
        this.queue(packet);
    }

    public sendPrivateMessage(sender: Pick<SocialPlayer, 'username' | 'rights'>, message: number[]): void {
        const packet = new Packet(51, PacketType.DYNAMIC_SMALL);
        packet.put(stringToLong(sender.username.toLowerCase()), 'LONG');
        packet.put(32767, 'SHORT');
        packet.put(nextMessageNumber(), 'INT24');
        packet.put(sender.rights);
        packet.putBytes(Buffer.from(message));
        this.queue(packet);
    }

    /** The sender's own private message, delivered: the client writes "To <name>: ..." of it. */
    public echoPrivateMessage(recipient: string, message: number[]): void {
        const packet = new Packet(71, PacketType.DYNAMIC_SMALL);
        packet.put(stringToLong(recipient), 'LONG');
        packet.putBytes(Buffer.from(message));
        this.queue(packet);
    }
    //packet - 129 - freezes client?

    public sendProjectile(
        position: Position,
        offsetX: number,
        offsetY: number,
        id: number,
        startHeight: number,
        endHeight: number,
        // The client cycle it lands on and the cycle it sets off, both counted from now (RuneScript's duration and
        // delay; client CreateProjectileMessageHandler.java:23)
        speed: number,
        lockon: number,
        delay: number,
        // The arc's slope and how far along its line the projectile starts (RuneScript's peak and arc): a spell's
        // unless given
        slope = 16,
        startOffset = 64,
    ) {
        if (!this.onClientMap(position.x + offsetX, position.y + offsetY) || !this.nameTile(position)) {
            return;
        }

        const packet = new Packet(1);
        packet.put(0);
        // The end tile's offset from the start, x first: the client reads them in that order
        packet.put(offsetX, 'byte');
        packet.put(offsetY, 'byte');
        packet.put(lockon, 'SHORT', 'BIG_ENDIAN');
        packet.put(id, 'SHORT', 'BIG_ENDIAN');
        packet.put(startHeight);
        packet.put(endHeight);
        packet.put(delay, 'SHORT', 'BIG_ENDIAN');
        packet.put(speed, 'SHORT', 'BIG_ENDIAN');
        packet.put(slope);
        packet.put(startOffset);
        this.queue(packet);
    }

    /**
     * A graphic played on a tile rather than on an actor: dust where rocks will fall, a lightning strike.
     * `height` lifts it off the ground; `delay` holds it back, in client cycles of 20 ms.
     */
    public sendStationaryGraphic(position: Position, id: number, height: number = 0, delay: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(202);
        // The tile within the reference's chunk-local square, x in the high bits; the reference is the tile itself
        packet.put(0);
        packet.put(id, 'SHORT', 'BIG_ENDIAN');
        packet.put(height);
        packet.put(delay, 'SHORT', 'BIG_ENDIAN');
        this.queue(packet);
    }

    /** The whole ignore list, which the client filters chat, messages and requests by. */
    public updateIgnoreList(names: readonly string[]): void {
        const packet = new Packet(211, PacketType.DYNAMIC_LARGE);
        names.forEach(name => packet.put(stringToLong(name), 'LONG'));
        this.queue(packet);
    }

    public updateFriendStatus(friendName: string, worldId: number): void {
        const packet = new Packet(156);
        packet.put(stringToLong(friendName.toLowerCase()), 'LONG');
        packet.put(worldId, 'SHORT');
        this.queue(packet);
    }

    public sendFriendServerStatus(status: 0 | 1 | 2): void {
        // 0 = loading, 1 = connecting to friend server, 2 = friend list
        const packet = new Packet(70);
        packet.put(status);
        this.queue(packet);
    }

    public playSong(songId: number): void {
        const packet = new Packet(217);
        packet.put(songId, 'SHORT', 'LITTLE_ENDIAN');
        this.queue(packet);
    }

    /**
     * Plays a jingle over the music. The client plays it for `lengthMs` and then goes back to the song it has been
     * told to play; send the jingle's own length.
     */
    public playQuickSong(jingleId: number, lengthMs: number): void {
        const packet = new Packet(40);
        packet.put(Math.min(Math.max(lengthMs, 0), 0xffffff), 'INT24');
        packet.put(jingleId, 'SHORT');

        this.queue(packet);
    }

    /**
     * Plays a synth to this player: `plays` is how many times the client plays it back to back (it loops it `plays - 1`
     * times, and plays nothing at 0; the 435 client has no volume here), once by default.
     */
    public playSound(soundId: number, plays: number = 1, delay: number = 0): void {
        const packet = new Packet(131);
        packet.put(soundId, 'SHORT');
        packet.put(plays);
        packet.put(delay, 'SHORT');

        this.queue(packet);
    }

    /**
     * Plays a synth at a tile to this player: `plays` (the low three bits, so up to 7) as for {@link playSound}, the
     * radius in the high four. What asks to be heard farther or later than the packet can say is heard as far and as late as it can, and
     * the log says so once for each sound: written as it is, the client would be sent a 0, and play nothing.
     */
    public playSoundAtPosition(
        soundId: number,
        soundX: number,
        soundY: number,
        plays: number = 1,
        radius: number = 5,
        delay: number = 0,
    ): void {
        if (!this.nameTile({ x: soundX, y: soundY })) {
            return;
        }

        if ((radius > FARTHEST_HEARD || delay > LATEST_BEGUN) && !soundsBeyond.has(soundId)) {
            soundsBeyond.add(soundId);
            logger.warn(
                `Sound ${soundId} asks to be heard ${radius} tiles off, ${delay} cycles late: a sound at a tile goes ${FARTHEST_HEARD} tiles and waits ${LATEST_BEGUN} cycles at most.`,
            );
        }

        const packet = new Packet(9);
        const offset = 0;
        packet.put(offset, 'BYTE');
        packet.put(soundId, 'SHORT');
        packet.put((plays & 7) + (Math.min(radius, FARTHEST_HEARD) << 4), 'BYTE');
        packet.put(Math.min(delay, LATEST_BEGUN), 'BYTE');

        this.queue(packet);
    }

    /** Has the client take the player to be on this plane, on the tile where they are: what changes it is sent next are on it. */
    public placeSelfOn(level: number): void {
        const { x, y } = this.player.position;
        const at = this.onClientMap(x, y);
        if (!at) {
            return;
        }
        const packet = new Packet(129);
        // Without the lowest bit, which would drop what steps they still have to take on the screen
        packet.put(level << 1);
        packet.put(at.offsetX);
        packet.put(at.offsetY);

        this.queue(packet);
    }

    public updateChunk(chunk: Chunk, chunkUpdates: ChunkUpdateItem[]): void {
        const at = this.onClientMap((chunk.position.x + 6) * 8, (chunk.position.y + 6) * 8);
        if (!at) {
            return;
        }

        const packet = new Packet(63, PacketType.DYNAMIC_LARGE);
        packet.put(at.offsetX);
        packet.put(at.offsetY);

        chunkUpdates.forEach(update => {
            if (update.type === 'ADD') {
                if (update.object && !update.object.reference) {
                    const offset = this.getChunkPositionOffset(update.object.x, update.object.y, chunk);
                    packet.put(241, 'BYTE');
                    packet.put((update.object.type << 2) + (update.object.orientation & 3));
                    packet.put(update.object.objectId, 'SHORT');
                    packet.put(offset);
                } else if (update.worldItem) {
                    const offset = this.getChunkPositionOffset(update.worldItem.position.x, update.worldItem.position.y, chunk);
                    packet.put(175, 'BYTE');
                    packet.put(update.worldItem.itemId, 'SHORT', 'LITTLE_ENDIAN');
                    packet.put(shownAmount(update.worldItem), 'SHORT');
                    packet.put(offset, 'BYTE');
                }
            } else if (update.type === 'REMOVE') {
                if (!update.object) {
                    logger.warn('Tried to remove object that does not exist.');
                    return;
                }

                const offset = this.getChunkPositionOffset(update.object.x, update.object.y, chunk);
                packet.put(143, 'BYTE');
                packet.put(offset);
                packet.put((update.object.type << 2) + (update.object.orientation & 3));
            }
        });

        this.queue(packet);
    }

    /** Whether the client's map, as it was last sent, reaches the chunk: nothing there can be told of otherwise. */
    public isOnMap(chunk: Chunk): boolean {
        return this.onClientMap((chunk.position.x + 6) * 8, (chunk.position.y + 6) * 8) !== null;
    }

    public clearChunk(chunk: Chunk): void {
        const at = this.onClientMap((chunk.position.x + 6) * 8, (chunk.position.y + 6) * 8);
        if (!at) {
            return;
        }

        const packet = new Packet(64);
        packet.put(at.offsetY, 'BYTE');
        packet.put(at.offsetX);

        this.queue(packet);
    }

    public setWorldItem(worldItem: WorldItem, position: Position, offset: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(175);
        packet.put(worldItem.itemId, 'SHORT', 'LITTLE_ENDIAN');
        packet.put(shownAmount(worldItem), 'SHORT');
        packet.put(offset, 'BYTE');

        this.queue(packet);
    }

    public removeWorldItem(worldItem: WorldItem, position: Position, offset: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(74);
        packet.put(offset, 'BYTE');
        packet.put(worldItem.itemId, 'SHORT');

        this.queue(packet);
    }

    public setLocationObject(locationObject: LandscapeObject, position: Position, offset: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(241);
        packet.put((locationObject.type << 2) + (locationObject.orientation & 3));
        packet.put(locationObject.objectId, 'SHORT');
        packet.put(offset);

        this.queue(packet);
    }

    public removeLocationObject(locationObject: LandscapeObject, position: Position, offset: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(143);
        packet.put(offset);
        packet.put((locationObject.type << 2) + (locationObject.orientation & 3));

        this.queue(packet);
    }

    /**
     * Plays an animation on an object already standing on its tile (a door swinging, a lever pulled). The object is
     * found by its tile and its shape; nothing new is spawned.
     */
    public animateLocationObject(locationObject: LandscapeObject, position: Position, animationId: number, offset: number = 0): void {
        if (!this.nameTile(position)) {
            return;
        }

        const packet = new Packet(49);
        packet.put(offset);
        packet.put((locationObject.type << 2) + (locationObject.orientation & 3));
        packet.put(animationId, 'SHORT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    /** Where a tile is on the map the client has, or null when that map does not reach it. */
    private onClientMap(x: number, y: number): { offsetX: number; offsetY: number } | null {
        const base = this.player.lastMapRegionUpdatePosition;
        const offsetX = x - base.chunkX * 8;
        const offsetY = y - base.chunkY * 8;
        const reached = offsetX >= 0 && offsetY >= 0 && offsetX < CLIENT_MAP_SIZE && offsetY < CLIENT_MAP_SIZE;
        return reached ? { offsetX, offsetY } : null;
    }

    /** Whether the map the client has reaches a tile: what lies beyond cannot be named to it. */
    public reaches({ x, y }: { x: number; y: number }): boolean {
        return this.onClientMap(x, y) !== null;
    }

    /**
     * Names the tile that the next packet is about. False, with nothing sent, when it is beyond the map the client has: then the
     * next packet must not be sent either. That happens to a player teleported this tick, who still has the map of before. The
     * client would leave such a thing out, but not one whose offset does not fit its byte: that goes out as 0, on the map's edge.
     */
    private nameTile({ x, y }: { x: number; y: number }): boolean {
        const at = this.onClientMap(x, y);
        if (!at) {
            return false;
        }
        const packet = new Packet(254);
        packet.put(at.offsetY);
        packet.put(at.offsetX);
        this.queue(packet);
        return true;
    }

    // Text dialogs = 356, 359, 363, 368, 374
    // Item dialogs = 519
    // Statements (no click to continue) = 210, 211, 212, 213, 214
    public showChatboxWidget(widgetId: number): void {
        const packet = new Packet(208);
        packet.put(widgetId, 'SHORT');

        this.queue(packet);
    }

    public setWidgetNpcHead(widgetId: number, childId: number, modelId: number): void {
        const packet = new Packet(160);
        packet.put(modelId, 'SHORT', 'LITTLE_ENDIAN');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public setWidgetPlayerHead(widgetId: number, childId: number): void {
        const packet = new Packet(210);
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public playWidgetAnimation(widgetId: number, childId: number, animationId: number): void {
        const packet = new Packet(24);
        packet.put(animationId, 'SHORT');
        packet.put((widgetId << 16) | childId, 'INT');

        this.queue(packet);
    }

    public showScreenAndTabWidgets(widgetId: number, tabWidgetId: number): void {
        const packet = new Packet(84);
        packet.put(tabWidgetId, 'SHORT');
        packet.put(widgetId, 'SHORT', 'LITTLE_ENDIAN');
        this.queue(packet);
    }

    public resetAllClientConfigs(): void {
        const packet = new Packet(14);
        this.queue(packet);
    }

    public updateClientConfig(configId: number, value: number): void {
        let packet: Packet;
        const metadata = this.player.metadata;
        if (!metadata.configs) {
            metadata.configs = [];
        }
        metadata.configs[configId] = value;

        // The short packet carries the value in one signed byte, so 0 to 127 only: 128 arrived as -128. A config packs
        // several varbits into one signed 32-bit word, so a value using the top lane is negative and needs the
        // full-width packet as much as a large positive one does.
        if (value < 0 || value > 127) {
            packet = new Packet(2);
            packet.put(value, 'INT');
            packet.put(configId, 'SHORT');
        } else {
            packet = new Packet(222);
            packet.put(value);
            packet.put(configId, 'SHORT');
        }

        this.queue(packet);
    }

    public setWidgetModelRotationAndZoom(widgetId: number, childId: number, rotationX: number, rotationY: number, zoom: number): void {
        const packet = new Packet(142);
        packet.put(rotationX, 'SHORT');
        packet.put(zoom, 'SHORT', 'LITTLE_ENDIAN');
        packet.put(rotationY, 'SHORT');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    /** Has a widget's model turn by itself: how fast about its x and its y axis, in 2048ths of a circle for each client cycle. */
    public turnWidgetModel(widgetId: number, childId: number, x: number, y: number): void {
        const packet = new Packet(117);
        packet.put(x, 'SHORT');
        packet.put(y, 'SHORT', 'LITTLE_ENDIAN');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public updateWidgetModel1(widgetId: number, childId: number, modelId: number): void {
        const packet = new Packet(250);
        packet.put(modelId, 'SHORT', 'LITTLE_ENDIAN');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public updateWidgetItemModel(widgetId: number, itemId: number, scale?: number): void {
        const packet = new Packet(21);

        // TODO (Jameskmonger) what should the default value of `scale` be?
        packet.put(scale || 0, 'SHORT');
        packet.put(itemId, 'SHORT', 'LITTLE_ENDIAN');
        packet.put(widgetId, 'SHORT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    /**
     * A RuneJS addition: a definition the client does not have from its cache (an item added on a running server),
     * as the opcode stream a cache file holds. Only for a client that reported the definitions feature.
     */
    public sendDefinition(type: 'item', id: number, data: Buffer): void {
        const packet = new Packet(86, PacketType.DYNAMIC_LARGE);
        packet.put(DEFINITION_TYPES[type], 'BYTE');
        packet.put(id, 'SHORT');
        packet.putBytes(ByteBuffer.fromNodeBuffer(data));
        this.queue(packet);
    }

    public updateWidgetString(widgetId: number, childId: number, value: string): void {
        const packet = new Packet(110, PacketType.DYNAMIC_LARGE);
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');
        packet.putString(value);

        this.queue(packet);
    }

    public updateWidgetColor(widgetId: number, childId: number, color: number): void {
        const packet = new Packet(231);
        packet.put(color, 'SHORT');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public closeActiveWidgets(): void {
        this.queue(new Packet(180));
    }

    public showScreenOverlayWidget(widgetId: number): void {
        const packet = new Packet(56);
        packet.put(widgetId, 'SHORT');
        this.queue(packet);
    }

    public showStandaloneScreenWidget(widgetId: number): void {
        const packet = new Packet(118);
        packet.put(widgetId, 'SHORT');
        this.queue(packet);
    }

    // @TODO this can support multiple items/slots !!!
    public sendUpdateSingleWidgetItem(widget: { widgetId: number; containerId: number }, slot: number, item: Item | null): void {
        const packet = new Packet(214, PacketType.DYNAMIC_LARGE);
        packet.put((widget.widgetId << 16) | widget.containerId, 'INT');
        packet.put(slot, 'SMART_SHORT');

        if (!item) {
            packet.put(0, 'SHORT');
        } else {
            packet.put(item.itemId + 1, 'SHORT'); // +1 because 0 means an empty slot

            if (item.amount >= 255) {
                packet.put(255, 'BYTE');
                packet.put(item.amount, 'INT');
            } else {
                packet.put(item.amount, 'BYTE');
            }
        }

        this.queue(packet);
    }

    public update(packet: Packet, widget: { widgetId: number; containerId: number }, container: ItemContainer): void {
        const packed = (widget.widgetId << 16) | widget.containerId;
        packet.put(packed, 'INT');

        const size = container.size;
        packet.put(size, 'SHORT');

        const bound = container.items.length * 7;
        const payload = new Packet(-1, PacketType.FIXED, bound); //TODO: change default value of allocatedSize from 5000 to something reasonable (64 - 256 as most RS packets are quite small)

        for (let index = 0; index < size; index += 8) {
            const { bitset, buffer } = this.segment(container, index);

            payload.put(bitset, 'BYTE');

            if (bitset == 0) {
                continue;
            }

            payload.putBytes(buffer);
        }

        packet.putBytes(this.strip(payload));

        this.queue(packet);
    }

    public sendUpdateAllWidgetItems(widget: { widgetId: number; containerId: number }, container: ItemContainer): void {
        const packet = new Packet(12, PacketType.DYNAMIC_LARGE);
        this.update(packet, widget, container);
    }

    public sendUpdateAllWidgetItemsById(widget: { widgetId: number; containerId: number }, itemIds: (number | null)[]): void {
        const container = new ItemContainer(itemIds.length);
        const items = itemIds.map(id => (id === null ? null : { itemId: id, amount: 1 }));
        container.setAll(items, false);

        this.sendUpdateAllWidgetItems(widget, container);
    }

    public setItemOnWidget(widgetId: number, childId: number, itemId: number, zoom: number): void {
        const packet = new Packet(120);
        packet.put(zoom, 'SHORT');
        packet.put(itemId, 'SHORT', 'LITTLE_ENDIAN');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public toggleWidgetVisibility(widgetId: number, childId: number, hidden: boolean): void {
        const packet = new Packet(115);
        packet.put(hidden ? 1 : 0, 'BYTE');
        packet.put((widgetId << 16) | childId, 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    /** Moves a widget's child this far right and down of where the cache has it, whatever it was moved by before. */
    public moveWidgetChild(widgetId: number, childId: number, offsetX: number, offsetY: number): void {
        const packet = new Packet(3);
        packet.put((widgetId << 16) | childId, 'INT');
        packet.put(offsetX, 'SHORT', 'LITTLE_ENDIAN');
        packet.put(offsetY, 'SHORT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    public showTabWidget(widgetId: number): void {
        const packet = new Packet(237);
        packet.put(widgetId, 'SHORT');
        this.queue(packet);
    }

    public sendTabWidget(tabIndex: number, widgetId: number | null): void {
        const packet = new Packet(140);
        packet.put(widgetId === null || widgetId === -1 ? 65535 : widgetId, 'SHORT');
        packet.put(tabIndex);

        this.queue(packet);
    }

    /** Makes a sidebar tab the open one (the 435's SET_CURRENT_TAB, opcode 6: the tab's index as a byte). */
    public setCurrentTab(tabIndex: number): void {
        const packet = new Packet(6);
        packet.put(tabIndex);
        this.queue(packet);
    }

    public blinkTabIcon(tabIndex: number): void {
        const packet = new Packet(88);
        packet.put(tabIndex);
        this.queue(packet);
    }

    public showFullscreenWidget(widgetId: number, secondaryWidgetId: number): void {
        const packet = new Packet(195);
        packet.put(secondaryWidgetId, 'SHORT');
        packet.put(widgetId, 'SHORT');

        this.queue(packet);
    }

    /** The form the client opens, by itself, on its Report Abuse button and on a chat line's "Report abuse". */
    public setReportAbuseWidget(widgetId: number): void {
        const packet = new Packet(130);
        packet.put(widgetId, 'SHORT', 'LITTLE_ENDIAN');
        this.queue(packet);
    }

    public showNumberInputDialogue(): void {
        const packet = new Packet(132);
        this.queue(packet);
    }

    public showTextInputDialogue(): void {
        const packet = new Packet(124);
        this.queue(packet);
    }

    public showChatDialogue(widgetId: number): void {
        const packet = new Packet(185);
        packet.put(widgetId, 'SHORT');
        this.queue(packet);
    }

    public updateCarryWeight(weight: number): void {
        const packet = new Packet(171);
        packet.put(weight, 'SHORT');

        this.queue(packet);
    }

    public showHintIcon(iconType: 2 | 3 | 4 | 5 | 6, position: Position, offset: number = 0): void {
        const packet = new Packet(186);
        packet.put(iconType, 'BYTE');
        packet.put(position.x, 'SHORT');
        packet.put(position.y, 'SHORT');
        packet.put(offset, 'BYTE');

        this.queue(packet);
    }

    /** Takes away whatever hint arrow the client shows: type 0, which the client reads as none (the rest is padding). */
    public hideHintIcon(): void {
        const packet = new Packet(186);
        packet.put(0, 'BYTE');
        packet.put(0, 'SHORT');
        packet.put(0, 'SHORT');
        packet.put(0, 'BYTE');

        this.queue(packet);
    }

    public showPlayerHintIcon(player: Player): void {
        const packet = new Packet(186);
        packet.put(10, 'BYTE');
        // The client counts players from one, as the player updates name them
        packet.put(player.worldIndex + 1, 'SHORT');

        // Packet requires a length of 6, so send some extra junk
        packet.put(0);
        packet.put(0);
        packet.put(0);

        this.queue(packet);
    }

    public showNpcHintIcon(npc: Npc): void {
        const packet = new Packet(186);
        packet.put(1, 'BYTE');
        packet.put(npc.worldIndex, 'SHORT');

        // Packet requires a length of 6, so send some extra junk
        packet.put(0);
        packet.put(0);
        packet.put(0);

        this.queue(packet);
    }

    public resetNpcHintIcon(): void {
        const packet = new Packet(186);
        packet.put(1, 'BYTE');
        packet.put(-1, 'SHORT');

        // Packet requires a length of 6, so send some extra junk
        packet.put(0);
        packet.put(0);
        packet.put(0);

        this.queue(packet);
    }

    /** Sends the client to the login screen, after whatever is still queued. */
    public logout(): void {
        this.flushQueue();

        this.socket.write(this.encipher(new Packet(181).toBuffer()));
    }

    public chatboxMessage(message: string): void {
        const packet = new Packet(82, PacketType.DYNAMIC_SMALL);
        packet.putString(message);

        this.queue(packet);
    }

    public consoleMessage(message: string): void {
        const packet = new Packet(83, PacketType.DYNAMIC_SMALL);
        packet.putString(message);

        this.queue(packet);
    }

    public sendConsoleCommand(command: string, help: string): void {
        const packet = new Packet(85, PacketType.DYNAMIC_SMALL);
        packet.putString(command);
        packet.putString(help);
        this.queue(packet);
    }

    public updateSkill(skillId: number, level: number, exp: number): void {
        const packet = new Packet(34);
        // A byte: nobody plays with more, but a scene may give a player thousands of hitpoints to live through it, and past the byte the client had 0
        packet.put(Math.min(level, 255));
        packet.put(skillId);
        // Experience is kept to the fraction (a hit gives a third of a point to hitpoints); the client shows whole points
        packet.put(Math.floor(exp), 'INT', 'LITTLE_ENDIAN');

        this.queue(packet);
    }

    /**
     * Sends the part of a composed map around where the player stands. The client passes over a map around the piece it has one around already
     * (MovedStatics.method789), so another map there is sent a piece aside first: the game puts a house on other ground each time (OSRS, cap1102).
     */
    public sendComposedMap(map: MapOfPieces): void {
        if (this.mapMissed || (this.piecesSent !== map && this.hasMapAroundHere())) {
            this.sendComposedMapAround(map, 1);
        }
        this.piecesSent = map;
        this.mapMissed = this.player.linkDead;
        this.sendComposedMapAround(map, 0);
        this.player.lastMapRegionUpdatePosition = this.player.position;
    }

    /** Whether the client's map lies around the piece the player stands on: it passes over any other sent around that. */
    private hasMapAroundHere(): boolean {
        const { lastMapRegionUpdatePosition: last, position } = this.player;
        return last.chunkX === position.chunkX && last.chunkY === position.chunkY;
    }

    /**
     * Sends a composed map piece by piece, around the piece so many west of the player's: the client copies them from its own cache and turns them. After
     * them come the keys of the map squares they are from, each once, in the order the client meets them.
     */
    private sendComposedMapAround(map: MapOfPieces, west: number): void {
        const { chunkLocalX, chunkLocalY, chunkX, chunkY, level } = this.player.position;
        const packet = new Packet(23, PacketType.DYNAMIC_LARGE);
        packet.put(chunkLocalY, 'short');
        packet.put(chunkLocalX + west * PIECE, 'short', 'le');
        packet.put(chunkX - west + PIECES_BEFORE, 'short');
        packet.put(level);
        packet.put(chunkY + PIECES_BEFORE, 'short');

        const squares = new Set<string>();
        packet.openBitBuffer();
        for (let at = 0; at < LEVELS; at++) {
            for (let x = 0; x < PIECES_SENT; x++) {
                for (let y = 0; y < PIECES_SENT; y++) {
                    const piece = map.pieceAt({ x: (chunkX - west + x) * PIECE, y: (chunkY + y) * PIECE, level: at });
                    packet.putBits(1, piece ? 1 : 0);
                    if (!piece) {
                        continue;
                    }
                    packet.putBits(2, piece.from.level & 3);
                    packet.putBits(10, piece.from.x >> 3);
                    packet.putBits(11, piece.from.y >> 3);
                    packet.putBits(2, piece.turn & 3);
                    packet.putBits(1, 0); // unused
                    squares.add(`l${piece.from.x >> 6}_${piece.from.y >> 6}`);
                }
            }
        }
        packet.closeBitBuffer();

        const encryptionEnabled = serverConfig.encryptionEnabled === undefined ? true : serverConfig.encryptionEnabled;

        for (const square of squares) {
            for (let seed = 0; seed < 4; seed++) {
                packet.put(encryptionEnabled ? (xteaRegions[square]?.key[seed] ?? 0) : 0, 'int');
            }
        }

        this.queue(packet);
    }

    /**
     * Sends the map around where the player stands now. From here on, and not from when it was asked for, the client counts
     * every tile from this map: it moves the objects and ground items it holds over to it, and drops its graphics,
     * projectiles and sounds. So only sending a map moves {@link Actor.lastMapRegionUpdatePosition}, here and in
     * {@link sendComposedMap}; what is sent between a teleport and its map is counted from the map before. One who had a map of
     * pieces here has the world's sent a piece aside first, for the same reason as there.
     */
    public updateCurrentMapChunk(): void {
        if (this.mapMissed || (this.piecesSent && this.hasMapAroundHere())) {
            this.sendWorldMapAround(1);
        }
        this.piecesSent = null;
        this.mapMissed = this.player.linkDead;
        this.sendWorldMapAround(0);
        this.player.lastMapRegionUpdatePosition = this.player.position;
    }

    /** Sends the world's own map around the piece so many west of the player's. */
    private sendWorldMapAround(west: number): void {
        const { chunkLocalX, chunkLocalY, chunkX, chunkY, level } = this.player.position;
        const packet = new Packet(166, PacketType.DYNAMIC_LARGE);
        packet.put(chunkLocalY, 'short');
        packet.put(chunkX - west + PIECES_BEFORE, 'short', 'le');
        packet.put(chunkLocalX + west * PIECE, 'short');
        packet.put(chunkY + PIECES_BEFORE, 'short', 'le');
        packet.put(level);

        const encryptionEnabled = serverConfig.encryptionEnabled === undefined ? true : serverConfig.encryptionEnabled;

        for (const [mapX, mapY] of keyedMapSquares(chunkX - west + PIECES_BEFORE, chunkY + PIECES_BEFORE)) {
            const xteaRegion = xteaRegions[`l${mapX}_${mapY}`];
            for (let seeds = 0; seeds < 4; seeds++) {
                packet.put(encryptionEnabled ? (xteaRegion?.key[seeds] ?? 0) : 0, 'int');
            }
        }

        this.queue(packet);
    }

    /**
     * The run energy the client shows, as a whole percentage.
     */
    public updateRunEnergy(percent: number): void {
        const packet = new Packet(18);
        packet.put(Math.max(0, Math.min(100, percent)));
        this.queue(packet);
    }

    /** Sets the option in one of the five places of other players' menu, or with `null` empties the place. */
    public updatePlayerOption(option: string | null, index: number = 0, placement: 'TOP' | 'BOTTOM' = 'BOTTOM'): void {
        const packet = new Packet(223, PacketType.DYNAMIC_SMALL);
        // The client empties a place on the word "null"
        packet.putString(option ?? 'null');
        packet.put(placement === 'TOP' ? 1 : 0);
        packet.put(index + 1);

        this.queue(packet);
    }

    public flushQueue(): void {
        if (!this.socket || this.socket.destroyed) {
            return;
        }

        const buffer = Buffer.concat([...this.packetQueue, ...this.updatingQueue].map(packet => this.encipher(packet)));
        if (buffer.length !== 0) {
            this.socket.write(buffer);
        }

        this.updatingQueue = [];
        this.packetQueue = [];
    }

    public queue(packet: Packet, updateTask: boolean = false): void {
        // What there is to say while the connection is gone waits for the client that comes back ({@link attach})
        if (!this.socket || (this.socket.destroyed && (updateTask || OF_THE_MOMENT.has(packet.packetId)))) {
            return;
        }

        const queue = updateTask ? this.updatingQueue : this.packetQueue;

        queue.push(packet.toBuffer());
    }

    /**
     * Enciphers a packet's opcode. The client deciphers them in the order they come, a step of its cipher each, so this
     * is done as a packet is sent and never before: one enciphered and then dropped, or sent out of turn, would leave
     * every packet after it unreadable.
     */
    private encipher(packet: Buffer): Buffer {
        packet[0] = (packet[0] + (this.player.outCipher?.rand() ?? 0)) & 0xff;
        return packet;
    }

    private putCameraPosition(packet: Packet, position: Position, height: number, speed: number, acceleration: number): void {
        packet.put(position.calculateChunkLocalX(this.player.lastMapRegionUpdatePosition));
        packet.put(position.calculateChunkLocalY(this.player.lastMapRegionUpdatePosition));
        packet.put(height, 'SHORT');
        packet.put(speed);
        packet.put(acceleration);
    }

    private getChunkPositionOffset(x: number, y: number, chunk: Chunk): number {
        const offsetX = x - (chunk.position.x + 6) * 8;
        const offsetY = y - (chunk.position.y + 6) * 8;
        return offsetX * 16 + offsetY;
    }

    private strip(packet: Packet): Buffer {
        const size = packet.writerIndex;
        const buffer = new ByteBuffer(size);
        packet.copy(buffer, 0, 0, size);
        return Buffer.from(buffer);
    }

    private segment(container: ItemContainer, start: number): { bitset: number; buffer: Buffer } {
        const bound = 7 * 8;
        const payload = new Packet(-1, PacketType.FIXED, bound);

        let bitset: number = 0;

        for (let offset = 0; offset < 8; offset++) {
            const item = container.items[start + offset];

            if (!item) {
                continue;
            }

            bitset |= 1 << offset;

            const large = item.amount >= 255;

            if (large) {
                payload.put(255, 'BYTE');
            }

            payload.put(item.amount, large ? 'INT' : 'BYTE');
            payload.put(item.itemId + 1, 'SHORT');
        }

        return { bitset, buffer: this.strip(payload) };
    }
}
