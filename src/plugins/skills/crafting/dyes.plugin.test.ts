import type { ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import dyes from './dyes.plugin';

const hooks = dyes.hooks as ItemOnItemActionHook[];

/** What comes of each of the plugin's pairs: the line, what is given, and the movement. */
const outcomes = hooks.map(({ handler }) => {
    const said: string[] = [];
    const given: string[] = [];
    const playAnimation = jest.fn();
    const player = {
        removeItem: jest.fn(),
        giveItem: (item: string) => given.push(item),
        skills: { addExp: jest.fn() },
        sendMessage: (text: string) => said.push(text),
        playAnimation,
    };
    void handler!({ player, usedSlot: 0, usedWithSlot: 1 } as never);
    return { line: said[0], given: given[0], movements: playAnimation.mock.calls.flat() };
});
const dyeings = outcomes.filter(({ line }) => line.includes('cape')).map(({ line, given }) => ({ line, cape: given }));

describe('mixing two dyes', () => {
    it("has the player mix them, by the pair's own movement", () => {
        expect(outcomes.filter(({ line }) => line.includes('mix')).map(({ given, movements }) => [given, ...movements])).toEqual([
            ['rs:orange_dye', 4349],
            ['rs:green_dye', 4350],
            ['rs:purple_dye', 4348],
        ]);
    });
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

    it('is no movement, as recorded', () => {
        expect(outcomes.filter(({ line }) => line.includes('cape')).flatMap(({ movements }) => movements)).toEqual([]);
    });
});
