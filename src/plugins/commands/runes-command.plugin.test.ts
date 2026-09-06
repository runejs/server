import type { PlayerCommandAction } from '@engine/action/pipe/player-command.action';
import type { Player } from '@engine/world/actor/player/player';
import plugin from './runes-command.plugin';

const ids: Record<string, number> = {
    'rs:air_rune': 556,
    'rs:water_rune': 555,
    'rs:earth_rune': 557,
    'rs:fire_rune': 554,
    'rs:mind_rune': 558,
    'rs:chaos_rune': 562,
};
jest.mock('@engine/config/config-handler', () => ({ findItem: (key: string) => (ids[key] ? { gameId: ids[key] } : null) }));

const run = (player: Player, set?: string) => {
    const hook = plugin.hooks?.[0] as { handler: (action: PlayerCommandAction) => void };
    hook.handler({ player, command: 'runes', isConsole: false, args: { set: set ?? 'all' } });
};

const player = () => {
    const given: Array<{ itemId: number; amount: number }> = [];
    const messages: string[] = [];
    const who = {
        giveItem: jest.fn((item: { itemId: number; amount: number }) => (given.push(item), true)),
        sendMessage: jest.fn((text: string) => messages.push(text)),
    };
    return { who: who as unknown as Player, given, messages };
};

describe('the runes command', () => {
    it('gives a thousand of each rune of the set', () => {
        const { who, given } = player();
        run(who, 'strike');
        expect(given).toEqual([556, 555, 557, 554, 558].map(itemId => ({ itemId, amount: 1000 })));
    });

    it('lists the sets for one it does not know', () => {
        const { who, given, messages } = player();
        run(who, 'ancient');
        expect(given).toHaveLength(0);
        expect(messages[0]).toMatch(/^Rune sets: strike, bolt/);
    });

    it('stops at a full inventory', () => {
        const { who, messages } = player();
        (who.giveItem as jest.Mock).mockReturnValue(false);
        run(who, 'bolt');
        expect(messages).toContain('Your inventory is full.');
    });
});
