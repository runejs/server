import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { gameId } from '@engine/config/item-keys';

const spawnPotato: commandActionHandler = details => {
    details.player.giveItem(gameId('rs:rotten_potato'));
};

export default spawnPotato;
