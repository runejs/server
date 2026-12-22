import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { objectId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { freeTileAround } from '@plugins/combat/core/squares';

/**
 * The leafy palms of the Kharazi Jungle, Cairn Isle and Shilo Village (20 August 2003): shaken, one drops a palm leaf and is
 * bare for a while. Lost City 377's quest_legends.rs2, where shaking one asks nothing of the Legends' Quest; the OSRS wiki's
 * transcript has the same two lines.
 *
 * UNVERIFIED (OO-5): how long it is bare. The OSRS wiki says "about 35 seconds", Lost City 44 ticks, which are 26. A
 * recording of one shaken twice would settle it.
 */
const LEAFY_PALM = 'rs:object/2975';
const BARE_PALM = 'rs:object/2976';
const BARE_TICKS = 58;
/** human_push */
const SHAKE_ANIMATION = 810;
const LEAF_TICKS = 100;

const shake: objectInteractionActionHandler = async ({ player, object, position }) => {
    player.sendMessage('You give the bamboo tree a good shake.');
    player.playAnimation(SHAKE_ANIMATION);
    await player.delayManager.scriptDelay(0);
    // Another player's shake may have come first
    if (!activeWorld.findObjectAtLocation(player, objectId(LEAFY_PALM)!, position).object) {
        return;
    }
    player.sendMessage('A palm leaf falls to the ground.');
    void player.instance.replaceGameObject(objectId(BARE_PALM)!, object, BARE_TICKS);
    const landsAt = freeTileAround(player, player.position, 1, 1) ?? player.position.copy();
    player.instance.spawnWorldItem(gameId('rs:palm_leaf'), landsAt, { owner: player, expires: LEAF_TICKS });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:leafy_palms',
    hooks: [{ type: 'object_interaction', objectIds: LEAFY_PALM, options: 'shake', walkTo: true, handler: shake }],
};

export default plugin;
