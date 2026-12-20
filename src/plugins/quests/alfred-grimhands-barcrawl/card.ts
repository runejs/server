import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { BARS, CARD_NAMES, type CardState, QUEST_ID, signedBars, visitedAllBars } from './stages';

/**
 * Reading the barcrawl card: 2004scape's scroll_barcrawl_card on the scroll (220 in the 435 cache, whose text lines
 * 1-12 are 2004scape's com_2 to com_13): the title, a blank line, and each bar completed or not. Once every bar has
 * signed, the player is too drunk to read it.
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
