import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { createCombatActor } from '../core/_testing';
import {
    activatePrayer,
    activePrayers,
    deactivateAllPrayers,
    drainResistance,
    injure,
    isPraying,
    prayAtAltar,
    prayerByKey,
    prayerMultiplier,
    prayers,
    protectsFrom,
    takePrayerPoints,
    togglePrayer,
} from './prayers';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));

const prayer = (key: string) => {
    const found = prayerByKey(key);
    if (!found) {
        throw new Error(`No prayer ${key}`);
    }
    return found;
};

const priest = (level = 52) => {
    const built = createCombatActor('player');
    Object.assign(built.actor, { headIcon: -1 });
    built.actor.skills.setExp(Skill.PRAYER, built.actor.skills.getExpForLevel(level));
    built.actor.skills.setLevel(Skill.PRAYER, level);
    return { ...built, player: built.actor as unknown as Player };
};

describe('the prayer table', () => {
    it('should have a button, a varp and a level for every prayer, none of them shared', () => {
        expect(new Set(prayers.map(prayer => prayer.button)).size).toBe(prayers.length);
        expect(new Set(prayers.map(prayer => prayer.varp)).size).toBe(prayers.length);
        expect(prayers.every(prayer => prayer.level >= 1)).toBe(true);
    });

    it('should put the eighteen standard prayers on varps 83 to 100 in tab order', () => {
        for (let i = 0; i < 18; i++) {
            expect(prayers[i].button).toBe(i);
            expect(prayers[i].varp).toBe(83 + i);
        }
    });
});

describe('turning a prayer on', () => {
    let who: ReturnType<typeof priest>;

    beforeEach(() => {
        who = priest();
    });

    it('should light it on the tab and give its boost', () => {
        activatePrayer(who.player, prayer('thick_skin'));

        expect(isPraying(who.player, 'thick_skin')).toBe(true);
        expect(who.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(83, 1);
        expect(prayerMultiplier(who.player, 'defence')).toBeCloseTo(1.05);
    });

    it('should turn off the others of its group', () => {
        activatePrayer(who.player, prayer('thick_skin'));
        activatePrayer(who.player, prayer('steel_skin'));

        expect(isPraying(who.player, 'thick_skin')).toBe(false);
        expect(isPraying(who.player, 'steel_skin')).toBe(true);
        expect(who.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(83, 0);
        expect(prayerMultiplier(who.player, 'defence')).toBeCloseTo(1.15);
    });

    it('should leave prayers of other groups on', () => {
        activatePrayer(who.player, prayer('thick_skin'));
        activatePrayer(who.player, prayer('burst_of_strength'));

        expect(activePrayers(who.player).map(prayer => prayer.key)).toEqual(['thick_skin', 'burst_of_strength']);
    });

    it('should refuse below the level, saying so, and leave the tab dark', () => {
        const novice = priest(10);

        expect(activatePrayer(novice.player, prayer('protect_from_melee'))).toBe(false);
        expect(novice.actor.sendMessage).toHaveBeenCalledWith(
            'You need a <col=000080>Prayer level of 43 to use Protect from Melee.</col>',
            true,
        );
        expect(novice.player.playSound).toHaveBeenCalledWith(2673);
        expect(novice.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(97, 0);
    });

    it('should refuse with no points left, saying so only when the level would allow the prayer', () => {
        who.player.skills.setLevel(Skill.PRAYER, 0);

        expect(activatePrayer(who.player, prayer('thick_skin'))).toBe(false);
        expect(who.actor.sendMessage).toHaveBeenCalledWith('You need to recharge your prayer at an altar.');

        const novice = priest(10);
        novice.player.skills.setLevel(Skill.PRAYER, 0);
        expect(activatePrayer(novice.player, prayer('protect_from_melee'))).toBe(false);
        expect(novice.actor.sendMessage).not.toHaveBeenCalled();
    });

    it('should show a protection prayer over the head, and clear it when it goes', () => {
        activatePrayer(who.player, prayer('protect_from_melee'));
        expect(who.player.headIcon).toBe(0);
        expect(protectsFrom(who.player, 'melee')).toBe(true);
        expect(protectsFrom(who.player, 'ranged')).toBe(false);

        togglePrayer(who.player, prayer('protect_from_melee'));
        expect(who.player.headIcon).toBe(-1);
    });
});

describe('the drain', () => {
    let who: ReturnType<typeof priest>;

    beforeEach(() => {
        who = priest(52);
    });

    it('should resist sixty plus twice the prayer bonus', () => {
        expect(drainResistance(who.player)).toBe(60);
        who.player.bonuses.skill.prayer = 5;
        expect(drainResistance(who.player)).toBe(70);
    });

    // The first tick is the one the prayer goes on in, which it does not pay for; a point goes when the counter passes
    // the resistance, not when it reaches it, so the first takes a tick longer than the rest
    it('should take a point from Thick Skin every twenty ticks', async () => {
        activatePrayer(who.player, prayer('thick_skin'));

        await who.advance(21);
        expect(who.player.skills.prayer.level).toBe(52);

        await who.advance(1);
        expect(who.player.skills.prayer.level).toBe(51);
        expect(who.player.outgoingPackets.updateSkill).toHaveBeenCalledWith(Skill.PRAYER, 51, expect.anything());

        await who.advance(20);
        expect(who.player.skills.prayer.level).toBe(50);
    });

    it('should take a point from Protect from Melee every five ticks', async () => {
        activatePrayer(who.player, prayer('protect_from_melee'));

        await who.advance(6);
        expect(who.player.skills.prayer.level).toBe(52);
        await who.advance(1);
        expect(who.player.skills.prayer.level).toBe(51);
        await who.advance(5);
        expect(who.player.skills.prayer.level).toBe(50);
    });

    it('should take points every five and sometimes six ticks against a resistance of 62, as recorded', async () => {
        who.player.bonuses.skill.prayer = 1;
        activatePrayer(who.player, prayer('protect_from_melee'));
        const lost: number[] = [];
        for (let tick = 1; tick <= 160; tick++) {
            const before = who.player.skills.prayer.level;
            await who.advance(1);
            if (who.player.skills.prayer.level < before) lost.push(tick);
        }
        const gaps = lost.slice(1).map((tick, i) => tick - lost[i]);
        expect(new Set(gaps)).toEqual(new Set([5, 6]));
        // 62 / 12 on the whole: one gap in six is a tick longer
        expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeCloseTo(62 / 12, 1);
    });

    it('should end every prayer when the points run out, and say so', async () => {
        who.player.skills.setLevel(Skill.PRAYER, 1);
        activatePrayer(who.player, prayer('protect_from_melee'));

        await who.advance(7);

        expect(who.player.skills.prayer.level).toBe(0);
        expect(isPraying(who.player, 'protect_from_melee')).toBe(false);
        expect(who.player.headIcon).toBe(-1);
        expect(who.actor.sendMessage).toHaveBeenCalledWith('You have run out of prayer points, you must recharge at an altar.');
    });

    it('should cost nothing to flick a prayer on for one tick at a time', async () => {
        for (let i = 0; i < 40; i++) {
            togglePrayer(who.player, prayer('protect_from_melee'));
            await who.advance(1);
            togglePrayer(who.player, prayer('protect_from_melee'));
            await who.advance(1);
        }
        expect(who.player.skills.prayer.level).toBe(52);
    });

    it('should keep what a prayer has run up while it is off, so holding it on for a few ticks is paid for', async () => {
        const melee = prayer('protect_from_melee');
        // Three ticks on, of which two count, and three off: 24 a time, past 60 on the third
        for (let i = 0; i < 2; i++) {
            togglePrayer(who.player, melee);
            await who.advance(3);
            togglePrayer(who.player, melee);
            await who.advance(3);
        }
        expect(who.player.skills.prayer.level).toBe(52);
        togglePrayer(who.player, melee);
        await who.advance(3);
        expect(who.player.skills.prayer.level).toBe(51);
    });

    it('should not count a prayer that is off', async () => {
        activatePrayer(who.player, prayer('protect_from_melee'));
        await who.advance(4);
        togglePrayer(who.player, prayer('protect_from_melee'));

        await who.advance(40);

        expect(who.player.skills.prayer.level).toBe(52);
    });

    it('should go on behind a window and in a delay, and shut nothing', async () => {
        activatePrayer(who.player, prayer('protect_from_melee'));
        await who.advance(6);
        const shut = jest.fn();
        Object.assign(who.player.interfaceState, { hasModalOpen: () => true, closeAllSlots: shut });
        void who.player.delayManager.applyDelay(8);

        await who.advance(8);

        // Two points in fourteen ticks, as with nothing in the way
        expect(who.player.skills.prayer.level).toBe(50);
        expect(shut).not.toHaveBeenCalled();
    });
});

describe('praying at an altar', () => {
    it('should bring the points back to the level', () => {
        const who = priest(30);
        who.player.skills.setLevel(Skill.PRAYER, 4);

        prayAtAltar(who.player, 645);

        expect(who.player.skills.prayer.level).toBe(30);
        expect(who.actor.playAnimation).toHaveBeenCalledWith(645);
        expect(who.actor.sendMessage).toHaveBeenCalledWith('You recharge your prayer points.');
    });

    it('should have the words of an altar with its own, but not for a boost', () => {
        const who = priest(30);
        const atNature = 'You recharge your prayer points at the altar of nature.';
        who.player.skills.setLevel(Skill.PRAYER, 4);

        prayAtAltar(who.player, 645, 32, atNature);
        who.player.skills.setLevel(Skill.PRAYER, 30);
        prayAtAltar(who.player, 645, 32, atNature);

        expect(who.actor.sendMessage.mock.calls).toEqual([[atNature], ['You boost your prayer points.']]);
    });

    it('should say so when already full', () => {
        const who = priest(30);

        prayAtAltar(who.player, 645);

        expect(who.actor.sendMessage).toHaveBeenCalledWith('You already have full prayer points.');
        expect(who.actor.playAnimation).not.toHaveBeenCalled();
    });
});

describe('losing points to something else', () => {
    let who: ReturnType<typeof priest>;

    beforeEach(() => {
        who = priest(52);
    });

    it('should say nothing when points are taken from none', () => {
        who.player.skills.setLevel(Skill.PRAYER, 3);
        takePrayerPoints(who.player, 3);
        takePrayerPoints(who.player, 3);
        expect(who.actor.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('should still end a prayer left on by what took the last point another way', () => {
        activatePrayer(who.player, prayer('protect_from_melee'));
        who.player.skills.setLevel(Skill.PRAYER, 0);
        takePrayerPoints(who.player, 1);
        expect(isPraying(who.player, 'protect_from_melee')).toBe(false);
        expect(who.actor.sendMessage).toHaveBeenCalledTimes(1);
    });
});

describe('an injury', () => {
    const BROKEN = "You've been injured and can't use protection prayers!";
    const REFUSED = "You've been injured and can't use that prayer!";

    it('ends the protection prayer, and no other, with a word', () => {
        const who = priest(70);
        activatePrayer(who.player, prayer('steel_skin'));
        activatePrayer(who.player, prayer('protect_from_melee'));
        injure(who.player, 8);
        expect(activePrayers(who.player).map(({ key }) => key)).toEqual(['steel_skin']);
        expect(who.actor.sendMessage).toHaveBeenCalledWith(BROKEN);
    });

    it('says nothing to one who was not protected', () => {
        const who = priest(70);
        injure(who.player, 8);
        expect(who.actor.sendMessage).not.toHaveBeenCalled();
    });

    it('keeps them from protecting themselves until it is over, and from nothing else', async () => {
        const who = priest(70);
        injure(who.player, 8);
        await who.advance(6);
        expect(activatePrayer(who.player, prayer('protect_from_magic'))).toBe(false);
        expect(who.actor.sendMessage).toHaveBeenLastCalledWith(REFUSED);
        expect(activatePrayer(who.player, prayer('steel_skin'))).toBe(true);
        await who.advance(1);
        expect(activatePrayer(who.player, prayer('protect_from_magic'))).toBe(true);
    });
});
