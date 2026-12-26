import type { Player } from '@engine/world/actor/player/player';

/** The lines this player is sent from now on. For "until they are told", where how long they walk there is by where somebody stood. */
export const told = (player: Player): string[] => {
    const lines: string[] = [];
    const { sendMessage } = player;
    player.sendMessage = ((line: string, ...rest: []) => {
        lines.push(String(line));
        return sendMessage.call(player, line, ...rest);
    }) as never;
    return lines;
};
