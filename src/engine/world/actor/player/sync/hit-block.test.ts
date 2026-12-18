import { DamageType } from '@engine/world/actor/update-flags';
import { ByteBuffer } from '@runejs/common';
import { clientHitpoints, putHit } from './hit-block';

/**
 * The 435 client holds a hit's hitpoints in a byte each and draws only their ratio, so they must fit.
 */
describe('the hit block', () => {
    it('sends hitpoints that fit a byte as they are', () => {
        expect(clientHitpoints(7, 10)).toEqual({ remaining: 7, maximum: 10 });
        expect(clientHitpoints(255, 255)).toEqual({ remaining: 255, maximum: 255 });
        expect(clientHitpoints(0, 99)).toEqual({ remaining: 0, maximum: 99 });
    });

    it('scales a maximum past a byte down to 255, keeping the ratio', () => {
        expect(clientHitpoints(5000, 5000)).toEqual({ remaining: 255, maximum: 255 });
        expect(clientHitpoints(2500, 5000)).toEqual({ remaining: 128, maximum: 255 });
        expect(clientHitpoints(0, 5000)).toEqual({ remaining: 0, maximum: 255 });
    });

    it('never shows a living actor at nothing, nor more than full', () => {
        expect(clientHitpoints(1, 5000)).toEqual({ remaining: 1, maximum: 255 });
        expect(clientHitpoints(5000, 5)).toEqual({ remaining: 5, maximum: 5 });
    });

    it('writes four bytes however large the numbers are', () => {
        const buffer = new ByteBuffer(8);
        putHit(buffer, { damageDealt: 300, damageType: DamageType.DAMAGE, remainingHitpoints: 4700, maxHitpoints: 5000 });
        expect([...buffer.slice(0, buffer.writerIndex)]).toEqual([255, DamageType.DAMAGE, 240, 255]);
    });
});
