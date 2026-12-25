import { createCombatActor } from './_testing';
import {
    IN_COMBAT_TICKS,
    combatStateOf,
    forgetAttackers,
    forgetDamage,
    rememberAttack,
    stillInTheFight,
    topDamageDealer,
    underAttackBy,
} from './combat-state';

const mockOnline = new Map<string, unknown>();
jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: (name: string) => mockOnline.get(name) ?? null } }));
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

    it('is kept by a leaver neither, but for whoever has the log of its death in hand', () => {
        const monster = createCombatActor('npc');
        const player = createCombatActor('player');
        rememberAttack(monster.actor, player.actor, 5);
        rememberAttack(monster.actor, player.actor, 2);
        rememberAttack(player.actor, monster.actor, 1);
        const { damageLog } = combatStateOf(monster.actor);
        monster.leave();
        expect(damageLog.get(player.actor)).toBe(7);
        for (const { actor } of [monster, player]) {
            const { attackers, damageLog: log, rememberedBy, target } = combatStateOf(actor);
            expect([attackers.size, log.size, rememberedBy.size, target]).toEqual([0, 0, 0, null]);
        }
    });

    it('still keeps whom they hit from logging out for ten seconds', async () => {
        const player = createCombatActor('player');
        const monster = createCombatActor('npc');
        rememberAttack(player.actor, monster.actor, 1);
        monster.leave();
        await player.advance(14);
        expect(stillInTheFight(player.actor)).toBe(true);
        await player.advance(1);
        expect(stillInTheFight(player.actor)).toBe(false);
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

/** Lost City 377's hero points: NPC_FINDHERO, and the drop scripts that end when it finds nobody. */
describe('whose kill it is', () => {
    const player = (username: string) => {
        const made = createCombatActor('player');
        Object.assign(made.actor, { username });
        mockOnline.set(username, made.actor);
        return made;
    };
    const logOut = (who: ReturnType<typeof player>, username: string): void => {
        who.leave();
        mockOnline.delete(username);
    };
    let monster: ReturnType<typeof createCombatActor>;
    const hero = () => topDamageDealer(combatStateOf(monster.actor));

    beforeEach(() => {
        mockOnline.clear();
        monster = createCombatActor('npc');
    });

    it('is the one who did the most', () => {
        const [ann, bob] = [player('ann'), player('bob')];
        rememberAttack(monster.actor, ann.actor, 5);
        rememberAttack(monster.actor, bob.actor, 4);
        expect(hero()).toBe(ann.actor);
        rememberAttack(monster.actor, bob.actor, 2);
        expect(hero()).toBe(bob.actor);
    });

    it("is nobody's when that one has logged out, and not the next one's", () => {
        const [ann, bob] = [player('ann'), player('bob')];
        rememberAttack(monster.actor, ann.actor, 5);
        rememberAttack(monster.actor, bob.actor, 4);
        logOut(ann, 'ann');
        expect(hero()).toBeNull();
        // Until the next one has done more
        rememberAttack(monster.actor, bob.actor, 2);
        expect(hero()).toBe(bob.actor);
    });

    it('is theirs again when they are back, with or without another blow', () => {
        const [ann, bob] = [player('ann'), player('bob')];
        rememberAttack(monster.actor, ann.actor, 5);
        rememberAttack(monster.actor, bob.actor, 6);
        logOut(ann, 'ann');
        const back = player('ann');
        expect(hero()).toBe(bob.actor);
        rememberAttack(monster.actor, back.actor, 2);
        expect(hero()).toBe(back.actor);
        logOut(back, 'ann');
        const again = player('ann');
        expect(hero()).toBe(again.actor);
    });

    it('is not taken by a monster that did more, but is named for it when no player did any', () => {
        const wolf = createCombatActor('npc');
        rememberAttack(monster.actor, wolf.actor, 50);
        expect(hero()).toBe(wolf.actor);
        const ann = player('ann');
        rememberAttack(monster.actor, ann.actor, 1);
        expect(hero()).toBe(ann.actor);
    });

    it('is counted anew once the monster has healed in full', () => {
        const [ann, bob] = [player('ann'), player('bob')];
        rememberAttack(monster.actor, ann.actor, 50);
        logOut(ann, 'ann');
        forgetDamage(monster.actor);
        rememberAttack(monster.actor, bob.actor, 1);
        expect(hero()).toBe(bob.actor);
    });
});
