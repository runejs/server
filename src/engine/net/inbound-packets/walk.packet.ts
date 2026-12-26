import type { PacketData } from '@engine/net/inbound-packet-handler';
import { LEAST_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';

/** The walk the client sends with a click on scenery, an item, an NPC or a player. */
const WALK_TO_INTERACT = 89;

const walkPacket = (player: Player, packet: PacketData) => {
    const { buffer, packetSize, packetId } = packet;

    let size = packetSize;
    if (packetId === 236) {
        size -= 14;
    }

    // Held by a binding spell or the like: the game says so on every click on the ground. The walk the client sends along with
    // a click on a thing is not one: what that is told is the interaction's to say
    const withAThing = packetId === WALK_TO_INTERACT;
    if (player.isFrozen()) {
        if (!withAThing) {
            player.sendMessage(player.frozenLine);
        }
        return;
    }
    // Delayed, or their feet held by a stun. While a delay holds them no interaction begins, so nothing else would say it
    const delayed = player.delayManager.isDelayed();
    if (delayed || player.delayManager.holdsFeet()) {
        if (delayed || !withAThing) {
            player.walkTrigger?.();
        }
        return;
    }

    const totalSteps = Math.floor((size - 5) / 2);
    const firstY = buffer.get('short', 'u', 'le');
    const ctrlHeld = buffer.get('byte') === 1;
    const firstX = buffer.get('short', 'u', 'le');

    const walkingQueue = player.walkingQueue;

    // Movement on the player's own initiative interrupts their weak scripts
    if (withAThing) {
        // The click on the thing comes right after, and does the rest
        player.interrupt('movement');
    } else {
        player.begins('movement');
    }

    walkingQueue.clear();
    walkingQueue.runsThisWalk = ctrlHeld && player.runEnergy >= LEAST_RUN_ENERGY;
    walkingQueue.valid = true;
    walkingQueue.add(firstX, firstY);

    for (let i = 0; i < totalSteps; i++) {
        const x = buffer.get('byte');
        const y = buffer.get('byte');
        walkingQueue.add(x + firstX, y + firstY);
    }
};

export default [
    {
        opcode: 73,
        size: -1,
        handler: walkPacket,
    },
    {
        opcode: 236,
        size: -1,
        handler: walkPacket,
    },
    {
        opcode: WALK_TO_INTERACT,
        size: -1,
        handler: walkPacket,
    },
];
