import { ByteBuffer } from '@runejs/common';

import { findItem, findNpc } from '@engine/config/config-handler';
import { type EquipmentSlot, type ItemDetails, equipmentIndex, headShows } from '@engine/config/item-config';
import { Packet, PacketType } from '@engine/net/packet';
import { stringToLong } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import type { UpdateFlags } from '@engine/world/actor/update-flags';
import { isPlayer } from '@engine/world/actor/util';
import type { Player } from '../player';
import { SyncTask, appendMovement, registerNewActors, syncTrackedActors } from './actor-sync';
import { putHit } from './hit-block';
import { stanceAnimations } from './stance';

/**
 * Handles the chonky player synchronization packet.
 */
export class PlayerSyncTask extends SyncTask<void> {
    private readonly player: Player;

    public constructor(player: Player) {
        super();
        this.player = player;
    }

    public async execute(): Promise<void> {
        return new Promise<void>(resolve => {
            const updateFlags: UpdateFlags = this.player.updateFlags;
            const playerUpdatePacket: Packet = new Packet(92, PacketType.DYNAMIC_LARGE);
            playerUpdatePacket.openBitBuffer();

            const updateMaskData = new ByteBuffer(5000);

            if (updateFlags.mapRegionUpdateRequired || this.player.metadata.teleporting) {
                playerUpdatePacket.putBits(1, 1); // Update Required
                playerUpdatePacket.putBits(2, 3); // Map Region changed (movement type - 0=nomove, 1=walk, 2=run, 3=mapchange
                playerUpdatePacket.putBits(1, this.player.appearsAnew ? 1 : 0); // Whether or not the client should discard the current walking queue: 0 has it walk to the tile
                playerUpdatePacket.putBits(2, this.player.position.level); // Player Height
                playerUpdatePacket.putBits(1, updateFlags.updateBlockRequired ? 1 : 0); // Whether or not an update flag block follows
                // The tile in the region the client will have: the new one with a region update, else the one it has
                // loaded. A move within it (a jump, an agility glide) sends no new region, and a tile counted from its
                // own region would land the player up to 8 tiles off
                const base = updateFlags.mapRegionUpdateRequired ? this.player.position : this.player.lastMapRegionUpdatePosition;
                playerUpdatePacket.putBits(7, this.player.position.x - base.chunkX * 8); // Player Local X
                playerUpdatePacket.putBits(7, this.player.position.y - base.chunkY * 8); // Player Local Y
            } else {
                appendMovement(this.player, playerUpdatePacket);
            }

            this.appendUpdateMaskData(this.player, updateMaskData, false);

            let nearbyPlayers = activeWorld.playerTree
                .colliding({
                    x: this.player.position.x - 15,
                    y: this.player.position.y - 15,
                    width: 32,
                    height: 32,
                })
                .filter(collision => collision?.actor && collision.actor.instance === this.player.instance);

            if (nearbyPlayers.length > 200) {
                nearbyPlayers = activeWorld.playerTree.colliding({
                    x: this.player.position.x - 7,
                    y: this.player.position.y - 7,
                    width: 16,
                    height: 16,
                });
            }

            const seenBefore = new Set(this.player.trackedPlayers);
            this.player.trackedPlayers = syncTrackedActors(
                playerUpdatePacket,
                this.player.position,
                actor => this.appendUpdateMaskData(actor as Player, updateMaskData),
                this.player.trackedPlayers,
                nearbyPlayers,
            ) as Player[];

            registerNewActors(playerUpdatePacket, this.player, this.player.trackedPlayers, nearbyPlayers, actor => {
                const newPlayer = actor as Player;
                const positionOffsetX = newPlayer.position.x - this.player.position.x;
                const positionOffsetY = newPlayer.position.y - this.player.position.y;

                // Add other player to this player's list of tracked players
                this.player.trackedPlayers.push(newPlayer);

                // Notify the client of the new player and their worldIndex
                playerUpdatePacket.putBits(11, newPlayer.worldIndex + 1);

                playerUpdatePacket.putBits(5, positionOffsetX); // World Position X axis offset relative to the main player
                playerUpdatePacket.putBits(5, positionOffsetY); // World Position Y axis offset relative to the main player
                playerUpdatePacket.putBits(3, newPlayer.faceDirection);
                playerUpdatePacket.putBits(1, 1); // Update is required
                // Discard client walking queues, but for one whom a script has put a step further: taken off the list and put on it again
                // in one update, they are still where the client last had them, and it walks them
                playerUpdatePacket.putBits(1, seenBefore.has(newPlayer) && !newPlayer.appearsAnew ? 0 : 1);

                this.appendUpdateMaskData(newPlayer, updateMaskData, true);
            });

            if (updateMaskData.writerIndex !== 0) {
                playerUpdatePacket.putBits(11, 2047);
                playerUpdatePacket.closeBitBuffer();

                playerUpdatePacket.putBytes(updateMaskData.flipWriter());
            } else {
                // No player updates were appended, so just end the packet here
                playerUpdatePacket.closeBitBuffer();
            }

            this.player.outgoingPackets.queue(playerUpdatePacket, true);
            resolve();
        });
    }

    private appendUpdateMaskData(player: Player, updateMaskData: ByteBuffer, forceUpdate?: boolean): void {
        const updateFlags = player.updateFlags;

        if (!updateFlags.updateBlockRequired && !forceUpdate) {
            return;
        }

        let mask: number = 0;

        if (updateFlags.damage !== null) {
            mask |= 0x100;
        }
        if (updateFlags.secondaryDamage !== null) {
            mask |= 0x40;
        }
        if (updateFlags.appearanceUpdateRequired || forceUpdate) {
            mask |= 0x20;
        }
        if (updateFlags.chatMessages.length !== 0) {
            mask |= 0x8;
        }
        if (updateFlags.faceActor !== null) {
            mask |= 0x4;
        }
        if (updateFlags.facePosition) {
            mask |= 0x10;
        }
        if (updateFlags.graphics) {
            mask |= 0x200;
        }
        if (updateFlags.animation !== undefined && updateFlags.animation !== null) {
            mask |= 0x1;
        }
        if (updateFlags.overheadText !== null) {
            mask |= 0x80;
        }
        if (updateFlags.exactMove !== null) {
            mask |= 0x400;
        }

        if (mask >= 0x100) {
            mask |= 0x2;
            updateMaskData.put(mask & 0xff);
            updateMaskData.put(mask >> 8);
        } else {
            updateMaskData.put(mask);
        }

        if (updateFlags.damage !== null) {
            putHit(updateMaskData, updateFlags.damage);
        }

        if (updateFlags.facePosition) {
            const position = updateFlags.facePosition;
            updateMaskData.put(position.x * 2 + 1, 'SHORT');
            updateMaskData.put(position.y * 2 + 1, 'SHORT', 'LITTLE_ENDIAN');
        }

        if (updateFlags.animation !== undefined && updateFlags.animation !== null) {
            const animation = updateFlags.animation;

            if (animation === null || animation.id === -1) {
                // Reset animation
                updateMaskData.put(-1, 'SHORT', 'LITTLE_ENDIAN');
                updateMaskData.put(0, 'BYTE');
            } else {
                const delay = animation.delay || 0;
                updateMaskData.put(animation.id, 'SHORT', 'LITTLE_ENDIAN');
                updateMaskData.put(delay, 'BYTE');
            }
        }

        if (updateFlags.faceActor !== null) {
            if (updateFlags.faceActor === 'CLEAR') {
                // Reset faced actor
                updateMaskData.put(65535, 'SHORT');
            } else {
                const actor = updateFlags.faceActor;
                let worldIndex = actor.worldIndex;

                if (isPlayer(actor)) {
                    // Client checks if index is less than 32768.
                    // If it is, it looks for an NPC.
                    // If it isn't, it looks for a player (subtracting 32768 to find the index).
                    worldIndex += 32768 + 1;
                }

                updateMaskData.put(worldIndex, 'SHORT');
            }
        }

        // The client reads the second hit after the faced actor and before chat
        if (updateFlags.secondaryDamage !== null) {
            putHit(updateMaskData, updateFlags.secondaryDamage);
        }

        // Then the exact move, its tiles in the viewer's loaded region
        if (updateFlags.exactMove !== null) {
            const move = updateFlags.exactMove;
            const base = this.player.lastMapRegionUpdatePosition;
            updateMaskData.put(move.startX - base.chunkX * 8);
            updateMaskData.put(move.startY - base.chunkY * 8);
            updateMaskData.put(move.endX - base.chunkX * 8);
            updateMaskData.put(move.endY - base.chunkY * 8);
            updateMaskData.put(move.startCycle, 'SHORT');
            updateMaskData.put(move.endCycle, 'SHORT', 'LITTLE_ENDIAN');
            updateMaskData.put(move.direction);
        }

        if (updateFlags.chatMessages.length !== 0) {
            const message = updateFlags.chatMessages[0];

            if (!message.data) {
                throw new Error('Chat message data is undefined');
            }

            updateMaskData.put(((message.color || 0 & 0xff) << 8) + (message.effects || 0 & 0xff), 'SHORT');
            updateMaskData.put(player.rights.valueOf(), 'BYTE');
            updateMaskData.put(message.data.length, 'BYTE');
            for (let i = 0; i < message.data.length; i++) {
                updateMaskData.put(message.data.readInt8(i), 'BYTE');
            }
        }

        if (updateFlags.appearanceUpdateRequired || forceUpdate) {
            const appearanceData = appearanceBlock(player);

            const appearanceDataSize = appearanceData.writerIndex;

            updateMaskData.put(appearanceDataSize);
            updateMaskData.putBytes(appearanceData.flipWriter());
        }

        if (updateFlags.graphics) {
            const delay = updateFlags.graphics.delay || 0;
            updateMaskData.put(updateFlags.graphics.id, 'SHORT', 'LITTLE_ENDIAN');
            updateMaskData.put((updateFlags.graphics.height << 16) | (delay & 0xffff), 'INT');
        }

        // The client reads the overhead text last, as a string ended by a zero byte
        if (updateFlags.overheadText !== null) {
            updateMaskData.putString(updateFlags.overheadText);
        }
    }
}

const appendBasicAppearanceItem = (buffer: ByteBuffer, player: Player, appearanceInfo: number, equipmentSlot: EquipmentSlot): void => {
    const item = player.getEquippedItem(equipmentSlot);
    if (item) {
        buffer.put(0x200 + item.itemId, 'SHORT');
    } else {
        buffer.put(0x100 + appearanceInfo, 'SHORT');
    }
};

const BODY_SLOTS = 12;

/**
 * A player's appearance as the update block carries it: gender, icons, what shows in each of the twelve body slots (an
 * item, the player's own kit, or nothing), colours, stance animations, name and combat level.
 */
export const appearanceBlock = (player: Player): ByteBuffer => {
    const equipment = player.equipment;
    const appearanceData = new ByteBuffer(500);
    appearanceData.put(player.appearance.gender); // Gender
    appearanceData.put(player.skullIcon);
    appearanceData.put(player.headIcon); // Prayer Icon

    if (player.unseen) {
        // Nothing in any of the twelve slots: the client draws a body of no parts
        for (let i = 0; i < BODY_SLOTS; i++) {
            appearanceData.put(0);
        }
    } else if (player.savedMetadata.npcTransformation) {
        appearanceData.put(65535, 'SHORT');
        appearanceData.put(player.savedMetadata.npcTransformation, 'SHORT');
    } else {
        for (let i = 0; i < 4; i++) {
            const itemId =
                i === equipmentIndex('main_hand') && player.shownInHand !== null ? player.shownInHand : equipment.items[i]?.itemId;

            if (itemId !== undefined) {
                appearanceData.put(0x200 + itemId, 'SHORT');
            } else {
                appearanceData.put(0);
            }
        }

        const torsoItem = player.getEquippedItem('torso');
        let torsoItemData: ItemDetails | null = null;
        if (torsoItem) {
            torsoItemData = findItem(torsoItem.itemId);
            appearanceData.put(0x200 + torsoItem.itemId, 'SHORT');
        } else {
            appearanceData.put(0x100 + player.appearance.torso, 'SHORT');
        }

        const offHandItem = player.shownInHand === null ? player.getEquippedItem('off_hand') : null;
        if (offHandItem) {
            appearanceData.put(0x200 + offHandItem.itemId, 'SHORT');
        } else {
            appearanceData.put(0);
        }

        if (
            torsoItemData &&
            torsoItemData.equipmentData &&
            torsoItemData.equipmentData.equipmentType &&
            torsoItemData.equipmentData.equipmentType === 'full_top'
        ) {
            appearanceData.put(0);
        } else {
            appearanceData.put(0x100 + player.appearance.arms, 'SHORT');
        }

        appendBasicAppearanceItem(appearanceData, player, player.appearance.legs, 'legs');

        const headItem = player.getEquippedItem('head');
        const shows = headShows(Boolean(headItem), headItem ? findItem(headItem.itemId)?.equipmentData?.equipmentType : undefined);

        if (shows.hair) {
            appearanceData.put(0x100 + player.appearance.head, 'SHORT');
        } else {
            appearanceData.put(0);
        }

        appendBasicAppearanceItem(appearanceData, player, player.appearance.hands, 'hands');
        appendBasicAppearanceItem(appearanceData, player, player.appearance.feet, 'feet');

        if (player.appearance.gender === 1 || !shows.beard) {
            appearanceData.put(0);
        } else {
            appearanceData.put(0x100 + player.appearance.facialHair, 'SHORT');
        }
    }

    [
        player.appearance.hairColor,
        player.appearance.torsoColor,
        player.appearance.legColor,
        player.appearance.feetColor,
        player.appearance.skinColor,
    ].forEach(color => appearanceData.put(color));

    const wielded = player.getEquippedItem('main_hand');
    let animations = stanceAnimations(wielded ? findItem(wielded.itemId)?.equipmentData?.weaponInfo?.animations : undefined);

    if (player.savedMetadata.npcTransformation) {
        const npc = findNpc(player.savedMetadata.npcTransformation);
        animations = [
            npc.animations?.stand || 0x328, // stand
            npc.animations?.turnAround || 0x337, // stand turn
            npc.animations?.walk || 0x333, // walk
            npc.animations?.turnAround || 0x334, // turn 180
            npc.animations?.turnRight || 0x335, // turn 90
            npc.animations?.turnLeft || 0x336, // turn 90 reverse
            npc.animations?.walk || 0x338, // run
        ];
    }

    // A script's stance (a log balance's walk) is over both the weapon's and an NPC form's
    if (player.stanceOverride) {
        animations = player.stanceOverride;
    }

    animations.forEach(animationId => appearanceData.put(animationId, 'SHORT'));

    appearanceData.put(stringToLong(player.username), 'LONG'); // Username
    appearanceData.put(player.skills.getCombatLevel()); // Combat Level
    // Anything here makes the client show "(skill-N)" in place of the combat level: the Games Room's ranks
    appearanceData.put(player.skillTotal, 'SHORT');

    return appearanceData;
};
