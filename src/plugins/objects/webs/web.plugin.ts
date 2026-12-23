import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { weaponAnimationsOf } from '@plugins/combat/core/attack-styles';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The big sticky webs (the Wilderness's, the Mage Arena's house, Ardougne's), as 2004scape's `web.rs2` has them and
 * a live OSRS recording confirms the lines: slashed with the wielded weapon when it has a slash, or with a knife or
 * a slashing weapon used on the web. A knife cuts one try in two, a weapon one in five; a cut web stays down 100
 * ticks. Before 2023 the weapon had to be wielded to slash, as here.
 */
const WEB = 'rs:object/733';
const SLASHED_WEB = 734;
const STAYS_CUT_TICKS = standsFor(100);
// 911 human_knife_slash; 2500 hacksword_slash (2004scape's synth, under OSRS's id)
const KNIFE_SLASH = 911;
const SLASH_SOUND = 2500;
const KNIFE_CHANCE = 2;
const WEAPON_CHANCE = 5;

const NO_BLADE = 'Only a sharp blade can cut through this sticky web.';

const cut = async (player: Player, object: LandscapeObject, animation: number, chance: number): Promise<void> => {
    player.playAnimation(animation);
    player.playSound(SLASH_SOUND);
    if (Math.floor(random() * chance) !== 0) {
        player.sendMessage('You fail to cut through it.');
        return;
    }
    player.sendMessage('You slash the web apart.');
    try {
        await player.delayManager.applyDelay(1);
    } catch {
        return;
    }
    void player.instance.replaceGameObject(SLASHED_WEB, object, STAYS_CUT_TICKS);
};

const slash: objectInteractionActionHandler = ({ player, object }) => {
    const animation = weaponAnimationsOf(player).attack?.slash;
    if (player.getEquippedItem('main_hand') === null || animation === undefined) {
        player.sendMessage(NO_BLADE);
        return;
    }
    void cut(player, object, animation, WEAPON_CHANCE);
};

const slashWith: itemOnObjectActionHandler = ({ player, object, item }) => {
    if (item.itemId === gameId('rs:knife')) {
        void cut(player, object, KNIFE_SLASH, KNIFE_CHANCE);
        return;
    }
    const animation = findItem(item.itemId)?.equipmentData?.weaponInfo?.animations?.attack?.slash;
    if (animation === undefined) {
        player.sendMessage(NO_BLADE);
        return;
    }
    void cut(player, object, animation, WEAPON_CHANCE);
};

export default {
    pluginId: 'rs:webs',
    hooks: [
        { type: 'object_interaction', objectIds: [WEB], options: 'slash', walkTo: true, handler: slash } as ObjectInteractionActionHook,
        { type: 'item_on_object', objectIds: [WEB], walkTo: true, handler: slashWith },
    ],
};
