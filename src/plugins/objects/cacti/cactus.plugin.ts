import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { statRandom } from '@engine/world/skill-util/stat-random';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The desert's cacti, cut for a drink of water into a waterskin (Lost City 377's `kharidian_cactus.rs2`, whose lines,
 * experience and minute of drought the OSRS wiki has too): with the slashing weapon wielded, or a knife or a slashing
 * weapon used on the cactus.
 */
const FULL = 'rs:object/2670';
const DRY = 'rs:object/2671';
const DRY_OBJECT = 2671;
const DRY_TICKS = standsFor(100);
const KNIFE_ANIMATION = 3747;
const SLASH_SOUND = 'rs:sound/hacksword_slash';
const SLASH_SOUND_DELAY = 15;
const WATER_SOUND = 'rs:sound/liquid';
/** `stat_random` on Woodcutting: about 12% at level 1 and 99% at 99 (Mod Ash). */
const ODDS = [30, 253] as const;
const CUT_XP = 10;
const FAILED_XP = 0.4;

/** Empty to full; each cut puts one more drink in the first skin that has room. */
const WATERSKINS = [0, 1, 2, 3, 4].map(drinks => gameId(`rs:waterskin_${drinks}`));

const slashAnimationOf = (itemId: number | undefined): number | undefined =>
    itemId === undefined ? undefined : findItem(itemId)?.equipmentData?.weaponInfo?.animations?.attack?.slash;

const topUp = (player: Player): boolean => {
    const slot = player.inventory.items.findIndex(item => !!item && WATERSKINS.slice(0, -1).includes(item.itemId));
    const skin = player.inventory.items[slot];
    if (!skin) {
        return false;
    }
    player.inventory.set(slot, { itemId: WATERSKINS[WATERSKINS.indexOf(skin.itemId) + 1], amount: 1 });
    return true;
};

const cut = (player: Player, cactus: LandscapeObject, animation: number): void => {
    player.playAnimation(animation);
    player.playSound(SLASH_SOUND, 1, SLASH_SOUND_DELAY);
    player.playSound(WATER_SOUND);
    if (statRandom(player.skills.getLevel('woodcutting'), ...ODDS)) {
        player.sendMessage(
            topUp(player) ? 'You top up your skin with water from the cactus.' : 'You have no empty waterskins to put the water in.',
        );
        player.skills.addExp('woodcutting', CUT_XP);
    } else {
        player.sendMessage('You fail to cut the cactus correctly and it gives no water this time.');
        player.skills.addExp('woodcutting', FAILED_XP);
    }
    void player.instance.replaceGameObject(DRY_OBJECT, cactus, DRY_TICKS);
};

export const cutWithWielded: objectInteractionActionHandler = ({ player, object }) => {
    const animation = slashAnimationOf(player.getEquippedItem('main_hand')?.itemId);
    if (animation === undefined) {
        player.sendMessage('You need a knife or other slashing weapon to cut the cactus...');
        return;
    }
    cut(player, object, animation);
};

const bladeAnimation = (itemId: number): number | undefined => (itemId === gameId('rs:knife') ? KNIFE_ANIMATION : slashAnimationOf(itemId));

const cutWith: itemOnObjectActionHandler = ({ player, object, item }) => {
    const animation = bladeAnimation(item.itemId);
    if (animation === undefined) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    cut(player, object, animation);
};

const alreadyDry: itemOnObjectActionHandler = ({ player, item }) => {
    player.sendMessage(
        bladeAnimation(item.itemId) === undefined ? 'Nothing interesting happens.' : 'This cactus is totally dry and has no fluid.',
    );
};

export default {
    pluginId: 'rs:kharidian_cacti',
    hooks: [
        { type: 'object_interaction', objectIds: [FULL], options: ['cut'], walkTo: true, handler: cutWithWielded },
        { type: 'item_on_object', objectIds: [FULL], walkTo: true, handler: cutWith },
        { type: 'item_on_object', objectIds: [DRY], walkTo: true, handler: alreadyDry },
    ],
} as ContentPlugin;
