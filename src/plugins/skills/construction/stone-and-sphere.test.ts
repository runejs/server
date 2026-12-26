import { AttackStone } from './attack-stone';
import { Sphere, pushOf } from './sphere';

describe('an attack stone', () => {
    it('cracks once a style has taken more than a quarter, a half, three quarters of what it bears', () => {
        const cracked = (damage: number): number => {
            const stone = new AttackStone(40);
            stone.take(damage, 'stab');
            return stone.cracks[1];
        };
        expect([10, 11, 20, 21, 30, 31, 39].map(cracked)).toEqual([0, 1, 1, 2, 2, 3, 3]);
    });

    it('shatters by one style alone, and not by the three together', () => {
        const stone = new AttackStone(40);
        stone.take(39, 'stab');
        stone.take(39, 'slash');
        stone.take(39, 'crush');
        stone.take(99, 'ranged');
        expect([stone.shattered, stone.cracks]).toEqual([false, [3, 3, 3]]);
        stone.take(1, 'crush');
        expect(stone.shattered).toBe(true);
    });
});

describe('a sphere', () => {
    it('is moved a step by a strike and four by a wave, and by nothing without an element', () => {
        expect(['rs:fire_strike', 'rs:water_bolt', 'rs:earth_blast', 'rs:wind_wave'].map(spell => pushOf(spell)?.steps)).toEqual([
            1, 2, 3, 4,
        ]);
        expect(['rs:crumble_undead', 'rs:ice_rush', 'rs:confuse'].map(pushOf)).toEqual([undefined, undefined, undefined]);
    });

    it('shows what it is furthest off by, in six shades at most, and hides the rest', () => {
        const sphere = new Sphere({ fire: 5, earth: -2 });
        expect(sphere.look).toBe(5);
        sphere.push('earth', 1);
        expect(sphere.look).toBe(5);
        sphere.push('fire', 3);
        expect(sphere.look).toBe(6);
        sphere.push('water', 8);
        expect(sphere.look).toBe(19);
        sphere.push('earth', 2);
        expect([sphere.look, sphere.balanced]).toEqual([13, false]);
        sphere.push('wind', 1);
        expect([sphere.look, sphere.balanced]).toEqual([0, true]);
    });
});
