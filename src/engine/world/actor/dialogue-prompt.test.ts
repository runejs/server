// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { type DialogueTree, Emote, dialogue } from '@engine/world/actor/dialogue';
import { Player } from '@engine/world/actor/player/player';
import { filestore } from '@server/game/game-server';

// The boxes, as the 435 cache has them, and its font, in which the lines are measured
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: () => ({ gameId: 4239 }),
}));

const PROMPT = 'Click here to continue';
const LINE = 'Skippy drinks the tea and clutches his forehead in pain.';

/** A player whose client keeps every box as it was last written, from the cache's own words on; `open` is the one that is up. */
const reader = () => {
    const written = new Map<number, string[]>();
    let open = -1;
    const wordsOf = (widget: number): string[] => {
        if (!written.has(widget)) {
            const { children } = filestore.widgetStore.decodeWidget(widget) as unknown as { children: { text?: string }[] };
            written.set(
                widget,
                [...children].map(({ text }) => text ?? ''),
            );
        }
        return written.get(widget)!;
    };
    const nothing = () => undefined;
    const player = Object.create(Player.prototype) as Player;
    const own = {
        type: 'player',
        metadata: {},
        displayName: 'Player',
        outgoingPackets: {
            setItemOnWidget: nothing,
            moveWidgetChild: nothing,
            setWidgetPlayerHead: nothing,
            playWidgetAnimation: nothing,
            updateWidgetString: (widget: number, child: number, text: string) => (wordsOf(widget)[child] = text),
        },
        interfaceState: {
            openWidget: (widget: number) => (open = widget),
            // Never clicked away: the box is looked at as it stands
            widgetClosed: () => new Promise(nothing),
            closeAllSlots: nothing,
        },
    };
    Object.entries(own).forEach(([key, value]) => Object.defineProperty(player, key, { value }));
    /** Whether the box that comes up has its prompt. */
    return async (tree: DialogueTree, held?: boolean): Promise<boolean> => {
        open = -1;
        void dialogue([player], tree, { held });
        await new Promise(setImmediate);
        expect(open).toBeGreaterThan(0);
        return wordsOf(open).includes(PROMPT);
    };
};

describe('the prompt of a box that goes by itself', () => {
    const text = (lines: number): string => Array(lines).fill(LINE).join('\n');

    it.each(
        [1, 2, 3, 4].flatMap(lines => [
            [`an item's, of ${lines} lines`, [item => [4239, text(lines)]]],
            [`two items', of ${lines} lines`, [items => ['rs:one', 'rs:other', text(lines)]]],
            [`a speaker's, of ${lines} lines`, [player => [Emote.GENERIC, text(lines)]]],
        ]) as [string, DialogueTree][],
    )('is not there in %s, and is back in the next like it', async (_, tree) => {
        const reads = reader();
        expect([await reads(tree), await reads(tree, true), await reads(tree, true), await reads(tree), await reads(tree)]).toEqual([
            true,
            false,
            false,
            true,
            true,
        ]);
    });

    it("is another player's own", async () => {
        const [one, other] = [reader(), reader()];
        const tree: DialogueTree = [item => [4239, LINE]];
        expect(await one(tree, true)).toBe(false);
        expect([await other(tree), await one(tree)]).toEqual([true, true]);
    });
});
