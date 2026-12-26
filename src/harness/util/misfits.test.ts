import { ByteBuffer, logger } from '@runejs/common';
import { fits, misfits, tellMisfits, watchMisfits } from './misfits';

describe('what does not fit the number it is written as', () => {
    it.each([
        [-128, 'byte', true],
        [255, 'BYTE', true],
        [256, 'byte', false],
        [-129, 'byte', false],
        [65535, 'SHORT', true],
        [65536, 'short', false],
        [5_000_000, 'int', true],
        ['a word', 'string', true],
    ])('%s as %s: %s', (value, kind, does) => {
        expect(fits(value, kind)).toBe(does);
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
