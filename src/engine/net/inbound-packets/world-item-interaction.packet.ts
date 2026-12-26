import { findItem } from '@engine/config/config-handler';
import type { PacketData } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { worldItemFor } from '@engine/world/items/world-item-for';
import { Position } from '@engine/world/position';

type Field = 'x' | 'y' | 'itemId';

/** The client's five options on an item on the ground (WorldItemInteractionMessageEncoder): each has a packet of its own, with its own order. */
const PACKETS: { opcode: number; option: number; fields: [Field, 'le' | 'be'][] }[] = [
    {
        opcode: 244,
        option: 1,
        fields: [
            ['x', 'le'],
            ['y', 'be'],
            ['itemId', 'be'],
        ],
    },
    {
        opcode: 190,
        option: 2,
        fields: [
            ['x', 'le'],
            ['itemId', 'be'],
            ['y', 'be'],
        ],
    },
    {
        opcode: 85,
        option: 3,
        fields: [
            ['y', 'be'],
            ['itemId', 'be'],
            ['x', 'le'],
        ],
    },
    {
        opcode: 65,
        option: 4,
        fields: [
            ['itemId', 'be'],
            ['y', 'be'],
            ['x', 'le'],
        ],
    },
    {
        opcode: 27,
        option: 5,
        fields: [
            ['x', 'be'],
            ['itemId', 'be'],
            ['y', 'be'],
        ],
    },
];

const TAKE = 3;

/**
 * What an option is called to content: the item's own word for it, "Light" or "Observe", in small letters. The third is Take for every
 * item that has no other word there, and content knows that as `pick-up`. Undefined for one the item does not have.
 */
export const groundOption = (options: readonly (string | null | undefined)[], option: number): string | undefined => {
    const named = options[option - 1]?.toLowerCase().replace(/ /g, '-');
    if (!named || named === 'take') {
        return option === TAKE || named ? 'pick-up' : undefined;
    }
    return named;
};

export default PACKETS.map(({ opcode, option, fields }) => ({
    opcode,
    size: 6,
    handler: (player: Player, { buffer }: PacketData): void => {
        const read = { x: 0, y: 0, itemId: 0 };
        for (const [field, endian] of fields) {
            read[field] = buffer.get('short', 'u', endian);
        }
        const worldItem = worldItemFor(player, new Position(read.x, read.y, player.position.level), read.itemId);
        const named = groundOption(findItem(read.itemId)?.groundOptions ?? [], option);
        if (worldItem && named) {
            player.begins();
            player.actionPipeline.call('spawned_item_interaction', player, worldItem, named);
        }
    },
}));
