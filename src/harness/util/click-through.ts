import { Player } from '@engine/world/actor/player/player';

/**
 * A player for a unit, without a world or a client: whoever talks to them has every box clicked on, and gets the answers that are told, in their
 * order. An answer that is not offered ends the talk. `said` has each box; `own` is what else the code under test asks of a player.
 */
export const clicksThrough = (own: object, picks: string[] = []): { player: Player; said: string[]; offered: string[][] } => {
    const said: string[] = [];
    const offered: string[][] = [];
    const left = [...picks];
    let lines: string[] = [];
    const startsAnew = (): void => void (lines = []);
    const player = Object.create(Player.prototype) as Player;
    const all = {
        type: 'player',
        metadata: {},
        displayName: 'Player',
        appearance: { gender: 0 },
        outgoingPackets: {
            setWidgetNpcHead: startsAnew,
            setWidgetPlayerHead: startsAnew,
            playWidgetAnimation: () => undefined,
            updateWidgetString: (_widget: number, child: number, text: string) => {
                // The title comes first, and begins a new menu
                lines = child === 0 ? [] : lines;
                lines[child] = text;
            },
        },
        interfaceState: {
            openWidget: () => said.push(lines.slice(1).join(' ')),
            closeAllSlots: () => undefined,
            widgetClosed: async () => {
                if (lines[0] === undefined) {
                    return { data: 0 };
                }
                offered.push(lines.slice(1));
                const picked = lines.slice(1).indexOf(left.shift()!);
                return picked === -1 ? {} : { data: picked + 1 };
            },
        },
        ...own,
    };
    for (const [name, value] of Object.entries(all)) {
        Object.defineProperty(player, name, { value, writable: true });
    }
    return { player, said, offered };
};
