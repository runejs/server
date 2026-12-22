import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from '../core/_testing';
import { combatStateOf, hitpointsOf } from '../core/combat-state';
import { REDEMPTION_GRAPHIC, REDEMPTION_SOUND, RETRIBUTION_GRAPHIC, redeem, retribute, smite } from './overheads';
import { prayerStateOf } from './prayers';

jest.mock('../core/hits', () => ({ queueHit: jest.fn() }));
import { queueHit } from '../core/hits';

const praying = (actor: Actor, key: string): Player => {
    const player = Object.assign(actor, { playGraphics: jest.fn() }) as unknown as Player;
    prayerStateOf(player).active.add(key);
    return player;
};

const withPrayer = (player: Player, level: number, points = level): void => {
    player.skills.setExp('prayer', player.skills.getExpForLevel(level));
    player.skills.setLevel('prayer', points);
};

describe('Smite', () => {
    it('takes a quarter of the damage from a player target, and nothing below four', () => {
        const attacker = praying(createCombatActor('player').actor, 'smite');
        const target = createCombatActor('player').actor as unknown as Player;
        withPrayer(target, 43);
        smite(attacker, target, 11);
        expect(target.skills.prayer.level).toBe(41);
        smite(attacker, target, 3);
        expect(target.skills.prayer.level).toBe(41);
    });

    it('does nothing to an NPC, or without the prayer', () => {
        const attacker = praying(createCombatActor('player').actor, 'smite');
        const npc = createCombatActor('npc').actor;
        npc.skills.setLevel('prayer', 10);
        smite(attacker, npc, 12);
        expect(npc.skills.prayer.level).toBe(10);

        const quiet = createCombatActor('player').actor as unknown as Player;
        const target = createCombatActor('player').actor as unknown as Player;
        withPrayer(target, 43);
        smite(quiet, target, 12);
        expect(target.skills.prayer.level).toBe(43);
    });
});

describe('Redemption', () => {
    it('heals a quarter of the prayer level below a tenth of the hitpoints and spends every point', () => {
        const player = praying(createCombatActor('player').actor, 'redemption');
        withPrayer(player, 49);
        player.skills.setExp('hitpoints', player.skills.getExpForLevel(50));
        player.skills.setLevel('hitpoints', 4);
        redeem(player);
        expect(hitpointsOf(player)).toBe(16);
        expect(player.skills.prayer.level).toBe(0);
        expect(prayerStateOf(player).active.size).toBe(0);
        expect(player.playGraphics).toHaveBeenCalledWith({ id: REDEMPTION_GRAPHIC, delay: 0, height: 0 });
        expect(player.playSound).toHaveBeenCalledWith(REDEMPTION_SOUND);
    });

    it('waits while the hitpoints are a tenth or more, and cannot save the dead', () => {
        const player = praying(createCombatActor('player').actor, 'redemption');
        withPrayer(player, 49);
        player.skills.setExp('hitpoints', player.skills.getExpForLevel(50));
        player.skills.setLevel('hitpoints', 5);
        redeem(player);
        expect(hitpointsOf(player)).toBe(5);
        player.skills.setLevel('hitpoints', 0);
        redeem(player);
        expect(hitpointsOf(player)).toBe(0);
        expect(player.skills.prayer.level).toBe(49);
    });
});

describe('Retribution', () => {
    it('strikes the attackers beside the dying player for up to a quarter of the prayer level', () => {
        const player = praying(createCombatActor('player').actor, 'retribution');
        withPrayer(player, 46);
        player.position = new Position(3200, 3200, 0);
        const beside = createCombatActor('npc').actor;
        beside.position = new Position(3201, 3200, 0);
        const far = createCombatActor('npc').actor;
        far.position = new Position(3204, 3200, 0);
        combatStateOf(player).attackers.set(beside, 0);
        combatStateOf(player).attackers.set(far, 0);

        retribute(player, () => 0.999);
        expect(player.playGraphics).toHaveBeenCalledWith({ id: RETRIBUTION_GRAPHIC, delay: 0, height: 0 });
        expect(queueHit).toHaveBeenCalledTimes(1);
        expect(queueHit).toHaveBeenCalledWith(beside, expect.objectContaining({ source: player, damage: 11, kind: 'hit' }));
    });

    it('can strike for nothing, and does nothing without the prayer', () => {
        const player = praying(createCombatActor('player').actor, 'retribution');
        withPrayer(player, 46);
        const beside = createCombatActor('npc').actor;
        beside.position = player.position.copy();
        combatStateOf(player).attackers.set(beside, 0);
        (queueHit as jest.Mock).mockClear();
        retribute(player, () => 0);
        expect(queueHit).toHaveBeenCalledWith(beside, expect.objectContaining({ damage: 0, kind: 'miss' }));

        (queueHit as jest.Mock).mockClear();
        prayerStateOf(player).active.clear();
        retribute(player);
        expect(queueHit).not.toHaveBeenCalled();
    });
});
