// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { type DialogueTree, Emote, dialogue } from '@engine/world/actor/dialogue';
import { Player } from '@engine/world/actor/player/player';

jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const EADGAR = 1113;
const PARROT = { npc: EADGAR, key: 'parrot', name: 'Parrot', head: 3624 };

/** What the first box of a talk is given for a head, and the name over it. */
const shownBy = async (tree: DialogueTree): Promise<Record<string, unknown>> => {
    const shown: Record<string, unknown> = {};
    const nothing = () => undefined;
    const player = Object.create(Player.prototype) as Player;
    const own = {
        type: 'player',
        metadata: {},
        outgoingPackets: {
            setWidgetNpcHead: (_widget: number, _child: number, npc: number) => (shown.npc = npc),
            updateWidgetModel1: (_widget: number, _child: number, model: number) => (shown.model = model),
            playWidgetAnimation: (_widget: number, _child: number, animation: number) => (shown.animation = animation),
            updateWidgetString: (_widget: number, child: number, text: string) => (child === 1 ? (shown.name = text) : undefined),
        },
        interfaceState: { openWidget: nothing, widgetClosed: () => new Promise(nothing), closeAllSlots: nothing },
    };
    Object.entries(own).forEach(([key, value]) => Object.defineProperty(player, key, { value }));
    void dialogue([player, { npc: EADGAR, key: 'eadgar', name: 'Eadgar' }, PARROT], tree);
    await new Promise(setImmediate);
    return shown;
};

describe('who speaks', () => {
    it('has the head of the NPC they are', async () => {
        expect(await shownBy([eadgar => [Emote.HAPPY, 'At the zoo, where else?']])).toEqual({
            npc: EADGAR,
            animation: 567,
            name: 'Eadgar',
        });
    });

    it('has a head of their own where they are nobody in the world, and its movement', async () => {
        expect(await shownBy([parrot => [Emote.PARROT, 'Sqwaawk...*hic*']])).toEqual({ model: 3624, animation: 1126, name: 'Parrot' });
    });
});
