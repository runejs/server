import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';

const rub: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('The charm hums.');
};

export default {
    pluginId: 'harness_pack:charm',
    hooks: [{ type: 'item_interaction', itemIds: 'harness_pack:lucky_charm', options: 'rub', handler: rub }],
};
