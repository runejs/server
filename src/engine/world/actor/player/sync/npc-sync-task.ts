import { ByteBuffer } from '@runejs/common';

import { Packet, PacketType } from '@engine/net/packet';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import type { Player } from '../player';
import { SyncTask, registerNewActors, syncTrackedActors } from './actor-sync';
import { putHit } from './hit-block';

/**
 * Handles the chonky npc synchronization packet for a specific player.
 */
export class NpcSyncTask extends SyncTask<void> {
    private readonly player: Player;

    public constructor(player: Player) {
        super();
        this.player = player;
    }

    public async execute(): Promise<void> {
        return new Promise<void>(resolve => {
            const npcUpdatePacket: Packet = new Packet(128, PacketType.DYNAMIC_LARGE);
            npcUpdatePacket.openBitBuffer();

            const updateMaskData = new ByteBuffer(5000);

            const nearbyNpcs = activeWorld.npcTree
                .colliding({
                    x: this.player.position.x - 15,
                    y: this.player.position.y - 15,
                    width: 32,
                    height: 32,
                })
                .filter(collision => {
                    const npc = (collision?.actor as Npc) || null;
                    return npc && npc.initialized && npc.visibleTo(this.player);
                });

            this.player.trackedNpcs = syncTrackedActors(
                npcUpdatePacket,
                this.player.position,
                actor => this.appendUpdateMaskData(actor as Npc, updateMaskData),
                this.player.trackedNpcs,
                nearbyNpcs,
            ) as Npc[];

            registerNewActors(npcUpdatePacket, this.player, this.player.trackedNpcs, nearbyNpcs, actor => {
                const newNpc = actor as Npc;
                const positionOffsetX = newNpc.position.x - this.player.position.x;
                const positionOffsetY = newNpc.position.y - this.player.position.y;

                // Add npc to this player's list of tracked npcs
                this.player.trackedNpcs.push(newNpc);

                // Notify the client of the new npc and their worldIndex
                npcUpdatePacket.putBits(15, newNpc.worldIndex);
                npcUpdatePacket.putBits(3, newNpc.faceDirection);
                npcUpdatePacket.putBits(5, positionOffsetX); // World Position X axis offset relative to the player
                npcUpdatePacket.putBits(5, positionOffsetY); // World Position Y axis offset relative to the player
                npcUpdatePacket.putBits(1, newNpc.updateFlags.updateBlockRequired ? 1 : 0); // Update is required
                npcUpdatePacket.putBits(1, 1); // Discard client walking queues
                npcUpdatePacket.putBits(13, newNpc.id);

                this.appendUpdateMaskData(newNpc, updateMaskData);
            });

            if (updateMaskData.writerIndex !== 0) {
                npcUpdatePacket.putBits(15, 32767);
                npcUpdatePacket.closeBitBuffer();

                npcUpdatePacket.putBytes(updateMaskData.flipWriter());
            } else {
                // No npc updates were appended, so just end the packet here
                npcUpdatePacket.closeBitBuffer();
            }

            this.player.outgoingPackets.queue(npcUpdatePacket, true);
            resolve();
        });
    }

    /**
     * As of 2024-09-03 this has been modified to include an extra `short` if
     * any updates are required. This extra `short` includes the `worldIndex`
     * for this NPC, which helps the client figure out which NPC to apply the
     * updates to.
     *
     * For the sake of efficiency, this `short` will only be added once, and it
     * will always be added after the first updated value's data is processed.
     *
     * Make sure to keep your client updated so that it can handle it.
     */
    private appendUpdateMaskData(npc: Npc, updateMaskData: ByteBuffer): void {
        const updateFlags = npc.updateFlags;
        if (!updateFlags.updateBlockRequired) {
            return;
        }

        let mask = 0;

        if (updateFlags.damage !== null) {
            mask |= 0x1;
        }
        if (updateFlags.secondaryDamage !== null) {
            mask |= 0x2;
        }
        if (updateFlags.appearanceUpdateRequired) {
            mask |= 0x80;
        }
        if (updateFlags.faceActor !== null) {
            mask |= 0x4;
        }
        if (updateFlags.chatMessages.length !== 0) {
            mask |= 0x40;
        }
        if (updateFlags.facePosition !== null) {
            mask |= 0x8;
        }
        if (updateFlags.animation) {
            mask |= 0x10;
        }

        if (updateFlags.graphics) {
            mask |= 0x20;
        }

        updateMaskData.put(mask, 'BYTE');

        let alreadyPutWorldIndex = false;
        const putWorldIndex = () => {
            if (alreadyPutWorldIndex) {
                return;
            }
            updateMaskData.put(npc.worldIndex, 'SHORT');
            alreadyPutWorldIndex = true;
        };

        if (updateFlags.damage !== null) {
            putHit(updateMaskData, updateFlags.damage);

            putWorldIndex();
        }

        if (updateFlags.graphics) {
            const { id, delay = 0, height } = updateFlags.graphics;
            updateMaskData.put(id, 'SHORT', 'LITTLE_ENDIAN');
            updateMaskData.put((height << 16) | (delay & 0xffff), 'INT');
            putWorldIndex();
        }

        if (updateFlags.faceActor !== null) {
            const actor = updateFlags.faceActor;

            if (actor === 'CLEAR') {
                // Reset faced actor
                updateMaskData.put(65535, 'SHORT');
            } else {
                let worldIndex = actor.worldIndex;

                if (isPlayer(actor)) {
                    // Client checks if index is less than 32768.
                    // If it is, it looks for an NPC.
                    // If it isn't, it looks for a player (subtracting 32768 to find the index).
                    worldIndex += 32768 + 1;
                }

                updateMaskData.put(worldIndex, 'SHORT');
            }

            putWorldIndex();
        }

        if (updateFlags.secondaryDamage !== null) {
            putHit(updateMaskData, updateFlags.secondaryDamage);
            putWorldIndex();
        }

        if (updateFlags.chatMessages.length !== 0) {
            const message = updateFlags.chatMessages[0];

            if (message.message) {
                updateMaskData.putString(message.message);
            } else {
                updateMaskData.putString('Undefined Message');
            }

            putWorldIndex();
        }

        if (updateFlags.appearanceUpdateRequired) {
            updateMaskData.put(npc.id, 'SHORT');
            putWorldIndex();
        }

        if (updateFlags.facePosition) {
            const position = updateFlags.facePosition;
            updateMaskData.put(position.x * 2 + 1, 'SHORT');
            updateMaskData.put(position.y * 2 + 1, 'SHORT', 'LITTLE_ENDIAN');
            putWorldIndex();
        }

        if (updateFlags.animation) {
            const animation = updateFlags.animation;

            if (animation === null || animation.id === -1) {
                // Reset animation
                updateMaskData.put(65535, 'SHORT');
                updateMaskData.put(0);
            } else {
                const delay = updateFlags.animation.delay || 0;
                updateMaskData.put(animation.id, 'SHORT');
                updateMaskData.put(delay);
            }
            putWorldIndex();
        }
    }
}
