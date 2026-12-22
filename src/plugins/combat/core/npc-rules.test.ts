import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { mayAttackNpc } from './npc-rules';

jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({}) }));

it('says that an NPC with no fight in it cannot be attacked (video UFgMqvI4to8, 8 December 2005)', () => {
    const said: string[] = [];
    const player = { sendMessage: (line: string) => said.push(line) } as unknown as Player;
    expect(mayAttackNpc(player, {} as Npc)).toBe(false);
    expect(said).toEqual(["You can't attack this npc."]);
});
