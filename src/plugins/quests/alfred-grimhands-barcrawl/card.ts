import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { BARS, CARD_NAMES, type CardState, QUEST_ID, signedBars, visitedAllBars } from './stages';

/**
 * Reading the barcrawl card: Lost City 377's scroll_barcrawl_card on the scroll (220 in the 435 cache, whose text lines
 * 1-12 are Lost City 377's com_2 to com_13): the title, a blank line, and each bar completed or not. Once every bar has
 * signed, the player is too drunk to read it. Read three times on a film of 26 September 2007 (yrKOp0Jhbs4, 1:29, 2:14 and 2:58),
 * word for word as here, blue, green and red.
 */
const SCROLL = 220;
const TITLE_LINE = 1;

/** The scroll's lines from its first (the title) down, as the card reads. */
export const cardLines = (card: CardState): string[] => {
    const signed = signedBars(card);
    return [
        '@blu@The Official Alfred Grimhand Barcrawl!',
        '',
        ...BARS.map(bar => (signed.includes(bar) ? `@gre@${CARD_NAMES[bar]} - Completed!` : `@red@${CARD_NAMES[bar]} - Not Completed...`)),
    ];
};

const showCard = (player: Player, card: CardState): void => {
    cardLines(card).forEach((text, line) => player.modifyWidget(SCROLL, { childId: TITLE_LINE + line, text }));
    player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
};

export const readCard: itemInteractionActionHandler = ({ player }) => {
    if (visitedAllBars(player)) {
        player.sendMessage('You are too drunk to be able to read the barcrawl card');
        return;
    }
    showCard(player, player.getQuest(QUEST_ID).metadata as CardState);
};
