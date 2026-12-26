import { ByteBuffer, logger } from '@runejs/common';
import { fits, fitsBits, misfits, tellMisfits, watchMisfits } from './misfits';

describe('what does not fit the number it is written as', () => {
    it.each([
        [-128, 'byte', true],
        [255, 'BYTE', true],
        [256, 'byte', false],
        [-129, 'byte', false],
        [65535, 'SHORT', true],
        [65536, 'short', false],
        [5_000_000, 'int', true],
        [16_777_216, 'INT24', false],
        [2 ** 32, 'int', false],
        ['a word', 'string', true],
        [true, 'byte', true],
        [undefined, 'byte', false],
        [Number.NaN, 'short', false],
        [null, 'int', false],
        [5n, 'long', true],
        [5, 'long', false],
    ])('%s as %s: %s', (value, kind, does) => {
        expect(fits(value, kind)).toBe(does);
    });

    it.each([
        [8191, 13, true],
        [8192, 13, false],
        [-1, 3, false],
        [Number.NaN, 1, false],
        // How far off somebody stands: a number with a sign
        [-16, 5, true],
        [15, 5, true],
        [16, 5, false],
    ])('%s in %i bits: %s', (value, bits, does) => {
        expect(fitsBits(value, bits)).toBe(does);
    });

    it('is told of bits that would be cut off, and of what is written past the end of a packet', () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
        watchMisfits();
        const bits = new ByteBuffer(2);
        bits.openBitBuffer();
        bits.putBits(13, 9000);
        bits.putBits(3, 7);
        expect(misfits()).toEqual([expect.stringMatching(/^9000 as 13 bits by .*misfits\.test\.ts/)]);

        watchMisfits();
        bits.putBits(1, 1);
        expect(misfits()).toEqual([expect.stringContaining('17 bits as more than a packet of 2')]);

        watchMisfits();
        const full = new ByteBuffer(1);
        full.put(1);
        full.put(1);
        expect(misfits()).toEqual([expect.stringContaining('2 bytes as more than a packet of 1')]);

        watchMisfits();
        const block = new ByteBuffer(2);
        block.putBytes(Buffer.from([1, 2]));
        expect(misfits()).toEqual([]);
        block.putBytes(Buffer.from([3]));
        expect(misfits()).toEqual([expect.stringContaining('3 bytes as more than a packet of 2')]);
        jest.restoreAllMocks();
    });

    it('is told once for each place that writes it, and fails the scene; what fits is written as ever', () => {
        jest.spyOn(logger, 'error').mockImplementation(() => undefined as never);
        const said = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
        watchMisfits();
        const buffer = new ByteBuffer(8);
        buffer.put(200);
        expect(() => tellMisfits()).not.toThrow();
        for (const level of [5000, 4990]) {
            buffer.put(level);
        }
        expect(buffer[0]).toBe(200);
        expect(misfits()).toHaveLength(1);
        expect(misfits()[0]).toMatch(/^5000 as a byte by .*misfits\.test\.ts:\d+.*, 2 times$/);
        expect(() => tellMisfits()).toThrow('do not fit');
        expect(said).toHaveBeenCalledWith(expect.stringContaining('MISFIT: 5000'));

        watchMisfits();
        expect(misfits()).toEqual([]);
        jest.restoreAllMocks();
    });
});
