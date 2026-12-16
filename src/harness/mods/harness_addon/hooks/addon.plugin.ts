import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem } from '@engine/config/config-handler';

const admire: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('The charm stall would buy that back.');
};

export default {
    pluginId: 'harness_addon:charm_stall',
    hooks: [{ type: 'item_interaction', itemIds: findItem('harness_pack:lucky_charm')!.gameId, options: 'admire', handler: admire }],
};
