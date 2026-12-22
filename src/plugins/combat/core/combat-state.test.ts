import { createCombatActor } from './_testing';
import { IN_COMBAT_TICKS, combatStateOf, forgetAttackers, rememberAttack, topDamageDealer, underAttackBy } from './combat-state';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));

describe('who an actor is under attack by', () => {
    it('should count an attacker for eight ticks from its swing', async () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        expect(underAttackBy(target.actor)).toEqual([goblin.actor]);

        await target.advance(IN_COMBAT_TICKS - 1);
        expect(underAttackBy(target.actor)).toEqual([goblin.actor]);

        await target.advance(1);
        expect(underAttackBy(target.actor)).toEqual([]);
    });

    it('should stop counting an attacker that is dying, so its killer may fight the next one at once', () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        combatStateOf(goblin.actor).dying = true;

        expect(underAttackBy(target.actor)).toEqual([]);
    });

    it('should stop counting an NPC that has left the world', () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        Object.assign(goblin.actor, { exists: false });

        expect(underAttackBy(target.actor)).toEqual([]);
    });
});

describe('who an actor remembers fighting', () => {
    it('is forgotten when they leave the world, by all who remember them', () => {
        const [monster, other, player, second] = ['npc', 'npc', 'player', 'player'].map(type =>
            createCombatActor(type as 'npc' | 'player'),
        );
        for (const { actor } of [monster, other]) {
            rememberAttack(actor, player.actor, 5);
            rememberAttack(actor, second.actor);
        }
        player.leave();
        for (const { actor } of [monster, other]) {
            expect([...combatStateOf(actor).attackers.keys()]).toEqual([second.actor]);
            expect(combatStateOf(actor).damageLog.size).toBe(0);
        }
        // A blow of theirs that lands late is not noted: they would not leave a second time
        rememberAttack(monster.actor, player.actor, 9);
        expect(topDamageDealer(combatStateOf(monster.actor))).toBeNull();
    });

    it('stays with a monster as it goes, for whoever settles its death, while the player forgets the monster', () => {
        const monster = createCombatActor('npc');
        const player = createCombatActor('player');
        rememberAttack(monster.actor, player.actor, 5);
        rememberAttack(monster.actor, player.actor, 2);
        rememberAttack(player.actor, monster.actor, 1);
        monster.leave();
        expect(topDamageDealer(combatStateOf(monster.actor))).toBe(player.actor);
        expect(combatStateOf(monster.actor).damageLog.get(player.actor)).toBe(7);
        expect(combatStateOf(player.actor).attackers.size).toBe(0);
        expect(combatStateOf(player.actor).rememberedBy.size).toBe(0);
    });

    it('is gone with a clean slate', () => {
        const player = createCombatActor('player');
        const monster = createCombatActor('npc');
        rememberAttack(player.actor, monster.actor, 1);
        forgetAttackers(player.actor);
        expect(combatStateOf(player.actor).attackers.size + combatStateOf(player.actor).damageLog.size).toBe(0);
        expect(combatStateOf(monster.actor).rememberedBy.size).toBe(0);
    });
});
