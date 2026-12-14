import type { Player } from '@engine/world/actor/player/player';
import { SidebarTab } from '@engine/world/actor/player/player';
import { ANCIENT_SPELLBOOK_WIDGET, SPELLBOOK_WIDGET } from './spells';

export type Spellbook = 'standard' | 'ancient';

/**
 * The book the player casts from, kept in their save.
 */
export const spellbookOf = (player: Player): Spellbook => (player.savedMetadata.spellbook === 'ancient' ? 'ancient' : 'standard');

export const spellbookWidget = (book: Spellbook): number => (book === 'ancient' ? ANCIENT_SPELLBOOK_WIDGET : SPELLBOOK_WIDGET);

/**
 * Shows the player's book on the magic tab.
 */
export const showSpellbook = (player: Player): void => {
    player.setSidebarWidget(SidebarTab.MAGIC, spellbookWidget(spellbookOf(player)));
};

/**
 * Changes the book the player casts from, and the magic tab with it. Content may call it (a quest that grants the
 * Ancient Magicks); the ancient altar does.
 */
export const setSpellbook = (player: Player, book: Spellbook): void => {
    player.savedMetadata.spellbook = book;
    showSpellbook(player);
};
