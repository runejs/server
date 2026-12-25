import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { tooDeepInTheWilderness } from '@plugins/buttons/magic-teleports.plugin';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { teleportAsSpell } from './spell-teleport';

/**
 * The skull sceptre, of four pieces that the Stronghold of Security's monsters drop, one kind on each floor. Its pieces join with a box each
 * (mlSPKyrFBPE, 27 September 2007, 6:15 to 6:25), and it teleports to the hole in the Barbarian Village "5 times" (Jagex's guide, 21 October
 * 2006), as a standard spell does (OSRS, recorded).
 *
 * UNVERIFIED (SOS-25): the line of the last use, 2009scape's, and that of divining, the RuneScape wiki's of December 2007. The same page says
 * that nobody has two whole ones, but not what the game says of it, so it is not kept to here. Films would settle them.
 */
const SCEPTRE = 'rs:skull_sceptre';
const CHARGES = 5;
const STRONGHOLD_ENTRANCE = { x: 3081, y: 3421 };

const JOINS: { pieces: [string, string]; makes: string; says: string }[] = [
    {
        pieces: ['rs:right_skull_half', 'rs:left_skull_half'],
        makes: 'rs:strange_skull',
        says: 'The two halves of the skull fit perfectly, they appear to have a fixing point, perhaps they are to be mounted on something?',
    },
    {
        pieces: ['rs:bottom_of_sceptre', 'rs:top_of_sceptre'],
        makes: 'rs:runed_sceptre',
        says: 'The two halves of the Sceptre fit perfectly. The Sceptre appears to be designed to have something on top.',
    },
    {
        pieces: ['rs:strange_skull', 'rs:runed_sceptre'],
        makes: SCEPTRE,
        says: 'The skull fits perfectly atop the Sceptre, you feel there is great magical power at work here.',
    },
];

const join =
    (makes: string, says: string): itemOnItemActionHandler =>
    async ({ player, usedSlot, usedWithSlot }) => {
        player.removeItem(usedSlot);
        player.removeItem(usedWithSlot);
        player.giveItem(makes);
        await dialogue([player], [item => [makes, says]]);
    };

const invoke: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    if (player.delayManager.isDelayed() || tooDeepInTheWilderness(player) || teleportBlocked(player)) {
        return;
    }
    const landing = new Position(STRONGHOLD_ENTRANCE.x, STRONGHOLD_ENTRANCE.y);
    if (!player.lock.mayStandOn(landing)) {
        player.sendMessage(player.lock.leaveRefusal);
        return;
    }
    if (!(await teleportAsSpell(player, landing))) {
        return;
    }
    const sceptre = player.inventory.items[itemSlot];
    if (sceptre?.itemId !== itemId) {
        return;
    }
    const charges = (sceptre.data?.charges ?? CHARGES) - 1;
    if (charges > 0) {
        player.inventory.set(itemSlot, { ...sceptre, data: { ...sceptre.data, charges } });
        player.sendMessage(`Your Skull Sceptre has ${charges} charges left.`);
    } else {
        player.removeItem(itemSlot);
        player.sendMessage('Your staff crumbles to dust as you use its last charge.');
    }
};

const divine: itemInteractionActionHandler = ({ player, itemSlot }) => {
    const charges = player.inventory.items[itemSlot]?.data?.charges ?? CHARGES;
    player.sendMessage(`Concentrating deeply, you divine that the sceptre has ${charges} charges left.`);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:skull_sceptre',
    hooks: [
        ...JOINS.map(({ pieces: [item1, item2], makes, says }) => ({
            type: 'item_on_item' as const,
            items: [{ item1, item2 }],
            handler: join(makes, says),
        })),
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SCEPTRE, options: 'invoke', handler: invoke },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: SCEPTRE, options: 'divine', handler: divine },
    ],
};

export default plugin;
