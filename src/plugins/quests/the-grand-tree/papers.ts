import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { showScroll } from '@plugins/items/books/papers.plugin';

/**
 * What the papers say: scroll.rs2. Hazelmere's is so on salmoneus.net's picture (kept on 4 February 2007), the plans on the runeweb picture that
 * Lost City names (11 September 2006). UNVERIFIED (CQ-119): the lumber order, Lost City's alone; a picture of it would settle it. The book and Glough's journal are with the other books (books.json).
 */
const HAZELMERES = [
    '',
    '',
    '',
    '',
    'Es lemanto meso pro eis prit ta Cinqo mond.',
    'Mi lovos ta lemanto Daconia arpos',
    'et Daconia arpos eto meriz ta priw!',
];
const LUMBER = [
    '',
    '@red@Karamja Shipyard',
    '',
    '@gre@Order',
    '',
    'Order for 30 Karamja battleships',
    'Lumber required: 2000',
    'Troop capacity: 300',
];
const INVASION = [
    '@red@Invasion',
    '',
    'Troops board three fleets of battleships at Karamja.',
    '@gre@Fleet one',
    'Attacks Misthalin from the south.',
    '@gre@Fleet two',
    'Groups at crandor and attacks Asgarnia from the west.',
    '@gre@Fleet three',
    'Sails north to attack Kandarin from south, reinforced',
    'by gnome foot soldiers leaving gnome stronghold.',
    '',
    '@red@Take no prisoners!',
];

const reads =
    (paper: string[]): itemInteractionActionHandler =>
    ({ player }) =>
        showScroll(player, paper);
export const readsScroll = reads(HAZELMERES);
export const readsOrder = reads(LUMBER);
export const readsPlans = reads(INVASION);
