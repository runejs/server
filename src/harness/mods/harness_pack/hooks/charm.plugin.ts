import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem } from '@engine/config/config-handler';

const rub: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('The charm hums.');
};

export default {
    pluginId: 'harness_pack:charm',
    hooks: [{ type: 'item_interaction', itemIds: findItem('harness_pack:lucky_charm')!.gameId, options: 'rub', handler: rub }],
};
