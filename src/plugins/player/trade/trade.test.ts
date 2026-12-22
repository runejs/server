import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { requestTrade } from './trade';

const SENT = 'Sending trade offer...';
const WARNING = 'Trading in the Wilderness is dangerous - you might get killed!';
const LUMBRIDGE = new Position(3222, 3218, 0);
const WILDERNESS = new Position(3090, 3540, 0);

const traderAt = (position: Position) => {
    const said: string[] = [];
    const player = {
        username: 'trader',
        position,
        interfaceState: { hasModalOpen: () => false },
        lock: { has: () => false },
        sendMessage: (text: string) => said.push(text),
    } as unknown as Player;
    return { player, said };
};

describe('asking for a trade warns of the Wilderness (video vS_kBeGudFY, 9 May 2006)', () => {
    it.each([
        ['when both stand in it', WILDERNESS, WILDERNESS, [SENT, WARNING]],
        ['when only the one who asks does', WILDERNESS, LUMBRIDGE, [SENT, WARNING]],
        ['when only the one asked does', LUMBRIDGE, WILDERNESS, [SENT, WARNING]],
        ['and not elsewhere', LUMBRIDGE, LUMBRIDGE, [SENT]],
    ])('%s', (_, at, otherAt, lines) => {
        const asking = traderAt(at);
        requestTrade(asking.player, traderAt(otherAt).player);
        expect(asking.said).toEqual(lines);
    });
});
