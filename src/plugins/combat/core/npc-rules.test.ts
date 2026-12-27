import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { combatStateOf, rememberAttack } from './combat-state';
import { brokenOff, mayAttackNpc } from './npc-rules';

jest.mock('./npc-details', () => ({ goesUnnoticed: () => false, npcDetailsOf: () => ({}) }));

it('says that an NPC with no fight in it cannot be attacked (video UFgMqvI4to8, 8 December 2005)', () => {
    const said: string[] = [];
    const player = { sendMessage: (line: string) => said.push(line) } as unknown as Player;
    expect(mayAttackNpc(player, {} as Npc)).toBe(false);
    expect(said).toEqual(["You can't attack this npc."]);
});

describe('single-way combat', () => {
    const goblinAt = (x: number) => {
        const goblin = createCombatActor('npc');
        goblin.actor.position = new Position(x, 3200, 0);
        return goblin.actor as unknown as Npc;
    };
    const [self, other] = [createCombatActor('player'), createCombatActor('player')];
    const walk = { clear: jest.fn() };
    Object.assign(self.actor, { walkingQueue: walk });
    const said = () => (self.actor.sendMessage as jest.Mock).mock.calls.flat();

    beforeEach(() => {
        self.actor.position = new Position(3200, 3200, 0);
        (self.actor.sendMessage as jest.Mock).mockClear();
        walk.clear.mockClear();
        combatStateOf(self.actor).attackers.clear();
    });

    it.each([
        ['on whom another is', 5, "I'm already under attack."],
        ['on whom another is, eleven tiles from the one they are after', 11, "I'm already under attack."],
        ['who is too far from it to be told yet', 12, null],
    ])('is over for a player %s', (_, away, line) => {
        const goblin = goblinAt(3200 + away);
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(false);
        rememberAttack(self.actor, goblinAt(3201));
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(line !== null);
        expect(said()).toEqual(line ? [line] : []);
        // The walk that came with the click goes no further once they are told
        expect(walk.clear).toHaveBeenCalledTimes(line ? 1 : 0);
    });

    it('goes on for a player on whom only one is that fights beside others', () => {
        const goblin = goblinAt(3203);
        const beside = goblinAt(3201);
        combatStateOf(beside).besideOthers = true;
        rememberAttack(self.actor, beside);
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(false);
        rememberAttack(self.actor, goblinAt(3199));
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(true);
    });

    it('is over for a player whose monster somebody else has', () => {
        const goblin = goblinAt(3203);
        rememberAttack(goblin, self.actor);
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(false);
        rememberAttack(goblin, other.actor);
        expect(brokenOff(self.actor as unknown as Player, goblin)).toBe(true);
        expect(said()).toEqual(['Someone else is fighting that.']);
    });
});
