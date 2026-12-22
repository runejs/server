import type { ButtonAction } from '@engine/action/pipe/button.action';
import { gameId } from '@engine/config/item-keys';
import { emotes, handler, skillCapeEmotes } from './player-emotes.plugin';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    widgets: { emotesTab: 464 },
}));

const SKILLCAPE = Number(Object.entries(emotes).find(([, { name }]) => name === 'SKILLCAPE')![0]);
const REFUSAL = 'You need to be wearing a Skill Cape in order to perform that emote.';

/** The skillcape emote, clicked with this on the player's back. */
const perform = async (worn?: number) => {
    const boxes: string[] = [];
    const animations: number[] = [];
    await handler({
        buttonId: SKILLCAPE,
        player: {
            getEquippedItem: () => (worn === undefined ? null : { itemId: worn, amount: 1 }),
            sendMessage: (text: string, box?: boolean) => box && boxes.push(text),
            playAnimation: (id: number) => animations.push(id),
            playGraphics: jest.fn(),
        },
    } as unknown as ButtonAction);
    return { boxes, animations };
};

describe('the skillcape emote (video rrYcZsMBOgM, 25 December 2006)', () => {
    it('is refused in a box without a cape, and in one that is no skill cape', async () => {
        expect(await perform()).toEqual({ boxes: [REFUSAL], animations: [] });
        expect(await perform(gameId('rs:cape'))).toEqual({ boxes: [REFUSAL], animations: [] });
    });

    it("is the worn cape's own", async () => {
        const [cape] = skillCapeEmotes;
        expect(await perform(cape.itemIds[0])).toEqual({ boxes: [], animations: [cape.animationId] });
    });
});
