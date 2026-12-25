import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { distanceToFootprint } from '@plugins/combat/core/reach';
import { turnOn } from '@plugins/combat/core/turn-on';
import { activatePrayer, deactivateAllPrayers, prayerByKey } from '@plugins/combat/prayer/prayers';
import { Scene } from './scene';

/**
 * A vampire of the Haunted Woods (world/morytania/vampires.plugin.ts): among his claws a bite now and then, which takes a point of
 * Strength when it hurts, and gives him back what it took.
 */
const AT = { x: 3222, y: 3218 };
const [BITES, CLAWS] = [1263, 1264];
const BITE_SOUND = 886;

describe("a vampire's bite", () => {
    let scene: Scene;
    afterEach(() => scene.destroy());

    /** What each bite and claw did over so many ticks, his hitpoints put at 20 before each. */
    const fight = async (ticks: number, protectedFromIt: boolean) => {
        scene = await Scene.create({ seed: 1220 });
        scene.placePlayer({
            at: AT,
            skills: { defence: 1, strength: 99, prayer: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        const vampire = (await scene.spawnNpc('rs:vampire:1223', { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { time } = await scene.begin();
        const self = scene.world.findPlayer(scene.username)!;
        deactivateAllPrayers(self);
        if (protectedFromIt) {
            activatePrayer(self, prayerByKey('protect_from_melee')!);
        }
        turnOn(vampire, self, { leash: 100 });
        await time.advance(6);
        // Beside them by now: something in his way would leave the fight without a blow
        expect(distanceToFootprint(self, vampire)).toBe(1);
        const attacks: { kind: number; strength: number; healed: number; sounded: boolean }[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            self.skills.setLevel('hitpoints', 5000);
            self.skills.setLevel('prayer', 99);
            self.skills.setLevel('strength', 99);
            setHitpoints(vampire, 20);
            const { observations } = await time.advance(1);
            const attack = observations.find(
                ({ type, animation }) => type === 'npc.animation' && [BITES, CLAWS].includes(Number(animation)),
            );
            if (attack) {
                attacks.push({
                    kind: Number(attack.animation),
                    strength: 99 - self.skills.strength.level,
                    healed: hitpointsOf(vampire) - 20,
                    sounded: observations.some(({ type, soundId }) => type === 'message.PlaySound' && Number(soundId) === BITE_SOUND),
                });
            }
        }
        return attacks;
    };

    it('comes about once in six, takes a point of Strength where it hurts, and gives him back as much', async () => {
        const attacks = await fight(600, false);
        const bites = attacks.filter(({ kind }) => kind === BITES);
        expect(attacks.length).toBeGreaterThan(130);
        expect(bites.length / attacks.length).toBeGreaterThan(1 / 12);
        expect(bites.length / attacks.length).toBeLessThan(1 / 3);
        expect(attacks.map(({ sounded }) => sounded)).toEqual(attacks.map(({ kind }) => kind === BITES));

        const hurt = bites.filter(({ strength }) => strength > 0);
        expect(hurt.length).toBeGreaterThan(3);
        expect(new Set(hurt.map(({ strength }) => strength))).toEqual(new Set([1]));
        // A blow of his is 7 at the most, and he comes by a point of his own now and then
        const healed = hurt.map(bite => bite.healed);
        expect(Math.min(...healed)).toBeGreaterThan(0);
        expect([Math.max(...healed) > 2, Math.max(...healed) <= 8]).toEqual([true, true]);
        expect(attacks.filter(({ kind }) => kind === CLAWS).every(claw => claw.strength === 0 && claw.healed <= 1)).toBe(true);
    }, 300_000);

    it('takes and gives nothing where a prayer stops it', async () => {
        const attacks = await fight(200, true);
        expect(attacks.some(({ kind }) => kind === BITES)).toBe(true);
        expect(attacks.every(({ strength, healed }) => strength === 0 && healed <= 1)).toBe(true);
    }, 300_000);
});
