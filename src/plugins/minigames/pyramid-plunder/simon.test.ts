import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { SIMON_PAYS, offersPlunder } from './talk';

/** What is said in the talk being played, and the answers still to give. */
let said: string[] = [];
let answers: string[] = [];

/** Plays a talk's tree as the chatbox would, a menu with a title of its own and an answer that leads on to another tree among the rest. */
const play = (tree: unknown[]): void => {
    for (const step of tree) {
        if (typeof step !== 'function') {
            const { type, execute, to } = step as { type?: string; execute?: () => void; to?: () => unknown[] };
            type === 'execute' ? execute!() : play(to!());
            continue;
        }
        const spoken = step();
        if (!String(step).trim().startsWith('options')) {
            said.push(spoken[1]);
            continue;
        }
        const choices: unknown[] = Array.isArray(spoken) ? spoken : spoken.choices;
        const answer = answers.shift()!;
        expect(choices).toContain(answer);
        play(choices[choices.indexOf(answer) + 1] as unknown[]);
    }
};

jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: async (_participants: unknown, tree: unknown[]) => play(tree),
}));

let paid = 0;
jest.mock('@plugins/items/give-or-drop', () => ({
    giveOrDrop: (_player: unknown, { amount }: { amount: number }) => {
        paid += amount;
    },
}));

const COMB = 'rs:ivory_comb';
const SEAL = 'rs:gold_seal';
const SCEPTRE = 'rs:pharoah_s_sceptre';

/** Talks to him with these things and gives these answers: what is left in the pack. */
const talksTo = async (things: string[], ...given: string[]): Promise<string[]> => {
    [said, answers, paid] = [[], given, 0];
    const pack = [...things];
    const player = {
        inventory: { has: (item: string | number) => pack.some(key => key === item || gameId(key) === item) },
        removeFirstItem: (key: string) => {
            const slot = pack.indexOf(key);
            if (slot !== -1) {
                pack.splice(slot, 1);
            }
            return slot;
        },
    } as unknown as Player;
    await offersPlunder(player, {} as Npc);
    expect(answers).toEqual([]);
    return pack;
};

describe('Simon Templeton, offered what is from the tomb', () => {
    const SHOWS = 'Yes, show me the money.';

    it('buys the lot', async () => {
        expect(await talksTo([COMB, SEAL, COMB], SHOWS)).toEqual([]);
        expect(paid).toBe(2 * SIMON_PAYS[COMB] + SIMON_PAYS[SEAL]);
        expect(said.join(' ')).not.toContain('gold coloured stick');
    });

    it('takes a sceptre among it for a fake, and buys the rest if asked to', async () => {
        expect(await talksTo([COMB, SCEPTRE, SEAL], SHOWS, 'Yes, as long as I get a decent price for them.')).toEqual([SCEPTRE]);
        expect(paid).toBe(SIMON_PAYS[COMB] + SIMON_PAYS[SEAL]);
        expect(said).toContain('Suit yerself.. You wanna sell the other artefacts you have?');
    });

    it('buys nothing of one who changes their mind over the sceptre', async () => {
        expect(await talksTo([COMB, SCEPTRE], SHOWS, "Nah, I've changed my mind.")).toEqual([COMB, SCEPTRE]);
        expect(paid).toBe(0);
    });
});
