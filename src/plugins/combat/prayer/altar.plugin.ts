import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { prayAtAltar } from './prayers';

/**
 * The altars with a Pray-at option in the 435 cache (LC 377's `prayer_altar` category; plans/server/review/prayer.md
 * PR-8, P10): churches and chapels, the chaos altars (411 is the Wilderness Chaos Temple's, a plain recharge in 2006),
 * the Altar of Guthix, the tribal and gorilla statues and Elidinis' statuette. The Edgeville
 * Monastery's (2640) recharges to two over the level (PR-11), and so does the Altar of nature under Mort Myre (3521). The ancient altar in the Jaldraocht pyramid (6552) changes
 * the spellbook instead (`spellbook.plugin.ts`).
 *
 * By the number the map has, which is the one a click names: Entrana's (10638) and Elidinis' (10389) show as others by a
 * quest's varbit. altar.test.ts holds the list to the map.
 */
export const ALTARS = [
    'rs:object/61',
    'rs:object/409',
    'rs:object/410',
    'rs:object/411',
    'rs:object/412',
    'rs:object/3863',
    'rs:object/4008',
    'rs:object/4859',
    'rs:object/8749',
    'rs:object/10389',
    'rs:object/10638',
    'rs:object/18254',
];
export const MONASTERY = 'rs:object/2640';
/** The one Filliman Tarlock's grotto becomes: Lost City 377's quest_druidspirit.rs2, a film of 17 October 2007 (9FWqA3_PG0c) and tip.it (4 July 2006). */
export const NATURE = 'rs:object/3521';
const BOOST = 2;

/**
 * The player's praying animation.
 */
const PRAY = 645;

const pray: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY);
};

const prayAtMonastery: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY, player.skills.prayer.levelForExp + BOOST);
};

const prayAtNature: objectInteractionActionHandler = ({ player }) => {
    const { level, levelForExp } = player.skills.prayer;
    if (level >= levelForExp + BOOST) {
        player.sendMessage('You have already boosted your prayer points.');
        return;
    }
    prayAtAltar(player, PRAY, levelForExp + BOOST);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:prayer_altar',
    hooks: [
        { type: 'object_interaction', objectIds: ALTARS, options: ['pray-at', 'pray'], walkTo: true, handler: pray },
        { type: 'object_interaction', objectIds: MONASTERY, options: 'pray-at', walkTo: true, handler: prayAtMonastery },
        { type: 'object_interaction', objectIds: NATURE, options: 'pray-at', walkTo: true, handler: prayAtNature },
    ],
};

export default plugin;
