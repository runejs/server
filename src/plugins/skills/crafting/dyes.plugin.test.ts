import type { ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import dyes from './dyes.plugin';

const hooks = dyes.hooks as ItemOnItemActionHook[];

/** Every "You dye the … cape …." the plugin can say, with the cape given. */
const dyeings = hooks.flatMap(({ handler }) => {
    const said: string[] = [];
    const given: string[] = [];
    const player = {
        removeItem: jest.fn(),
        giveItem: (item: string) => given.push(item),
        skills: { addExp: jest.fn() },
        sendMessage: (text: string) => said.push(text),
    };
    void handler!({ player, usedSlot: 0, usedWithSlot: 1 } as never);
    return said[0].includes('cape') ? [{ line: said[0], cape: given[0] }] : [];
});

describe('dyeing capes', () => {
    it('takes six dyes on each cape of another colour, the black one among them', () => {
        const colours = ['red', 'blue', 'yellow', 'green', 'purple', 'orange'];
        const expected = [...colours, 'black'].flatMap(from =>
            colours.filter(to => to !== from).map(to => `You dye the ${from} cape ${to}.`),
        );
        expect(dyeings.map(({ line }) => line).sort()).toEqual(expected.sort());
    });

    it("gives the dye's colour whatever the cape was", () => {
        const byColour: Record<string, Set<string>> = {};
        for (const { line, cape } of dyeings) {
            const colour = /cape (\w+)\./.exec(line)![1];
            byColour[colour] = (byColour[colour] ?? new Set()).add(cape);
        }
        expect(Object.fromEntries(Object.entries(byColour).map(([colour, capes]) => [colour, [...capes]]))).toEqual({
            red: ['rs:cape'],
            blue: ['rs:cape:1021'],
            yellow: ['rs:cape:1023'],
            green: ['rs:cape:1027'],
            purple: ['rs:cape:1029'],
            orange: ['rs:cape:1031'],
        });
    });
});
