import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { activeWorld } from '@engine/world';

export const handler: playerInitActionHandler = ({ player }) => {
    activeWorld.social.loggedIn(player.social);
    player.outgoingPackets.sendFriendServerStatus(2);
};

export default {
    pluginId: 'rs:update_friends_list',
    hooks: [{ type: 'player_init', handler }],
};
