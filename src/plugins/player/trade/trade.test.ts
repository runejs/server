import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { requestTrade } from './trade';

const SENT = 'Sending trade offer...';
const WARNING = 'Trading in the Wilderness is dangerous - you might get killed!';
const LUMBRIDGE = new Position(3222, 3218, 0);
const WILDERNESS = new Position(3090, 3540, 0);

const traderAt = (position: Position, { busy = false } = {}) => {
    const said: string[] = [];
    const player = {
        username: 'trader',
        position,
        interfaceState: { hasModalOpen: () => busy },
        lock: { has: () => false },
        metadata: {},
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

it('says the other player is busy, without a name (video 6ot_WXoGYl8, 5 November 2006)', () => {
    const asking = traderAt(LUMBRIDGE);
    requestTrade(asking.player, traderAt(LUMBRIDGE, { busy: true }).player);
    expect(asking.said).toEqual(['Other player is busy at the moment.']);
});

it('says so of one who is dying too', () => {
    const asking = traderAt(LUMBRIDGE);
    const { player } = traderAt(LUMBRIDGE);
    player.metadata.combat = { dying: true } as Player['metadata']['combat'];
    requestTrade(asking.player, player);
    expect(asking.said).toEqual(['Other player is busy at the moment.']);
});
