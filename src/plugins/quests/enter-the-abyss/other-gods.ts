import type { Player } from '@engine/world/actor/player/player';

/**
 * What the Mage of Zamorak will not speak to: "any item representing another god than Zamorak, although he will still teleport
 * players wearing items of another god" (RuneScape wiki, May 2010, and the OSRS wiki of 2018; that of May 2008 names the holy symbol).
 */
// UNVERIFIED (CQ-68): which items count, and his words, which are the RuneScape wiki's transcript without a date. The items here are the
// 435 cache's worn ones that bear either god's name or symbol. A film of him refusing would settle both.
const SARADOMIN = [
    'rs:holy_symbol',
    'rs:holy_book',
    'rs:saradomin_cape',
    'rs:saradomin_staff',
    'rs:saradomin_mjolnir',
    'rs:saradomin_banner',
    'rs:saradomin_full_helm',
    'rs:saradomin_platebody',
    'rs:saradomin_platelegs',
    'rs:saradomin_plateskirt',
    'rs:saradomin_kiteshield',
];
const GUTHIX = [
    'rs:book_of_balance',
    'rs:guthix_cape',
    'rs:guthix_staff',
    'rs:guthix_mjolnir',
    'rs:guthix_full_helm',
    'rs:guthix_platebody',
    'rs:guthix_platelegs',
    'rs:guthix_plateskirt',
    'rs:guthix_kiteshield',
];

export const wornGod = (player: Pick<Player, 'isItemEquipped'>): 'Saradomin' | 'Guthix' | undefined => {
    const wears = (item: string): boolean => player.isItemEquipped(item);
    if (SARADOMIN.some(wears)) {
        return 'Saradomin';
    }
    return GUTHIX.some(wears) ? 'Guthix' : undefined;
};
