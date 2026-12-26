import { ByteBuffer } from '@runejs/common';

/** The numbers of the first few messages of a server whose dice say this as it starts. */
const numbersFrom = (dice: number): number[] => {
    const random = jest.spyOn(Math, 'random').mockReturnValue(dice);
    let numbers: number[] = [];
    jest.isolateModules(() => {
        const { nextMessageNumber } = require('./private-message-number');
        numbers = Array.from({ length: 300 }, nextMessageNumber);
    });
    random.mockRestore();
    return numbers;
};
/** What the client reads of it. */
const received = (number: number): number => {
    const buffer = new ByteBuffer(3);
    buffer.put(number, 'INT24');
    return buffer[0] * 0x10000 + buffer[1] * 0x100 + buffer[2];
};

describe("private messages' numbers", () => {
    it.each([0, 0.2, 0.7, 0.99999999])('reach the client whole, each its own, wherever they begin (%d)', dice => {
        const numbers = numbersFrom(dice);
        expect(numbers.map(received)).toEqual(numbers);
        expect(new Set(numbers).size).toBe(300);
    });

    it('begin elsewhere after a restart', () => {
        const before = new Set(numbersFrom(0.2));
        expect(numbersFrom(0.7).filter(number => before.has(number))).toEqual([]);
    });
});
