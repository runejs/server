import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { prayAtAltar } from './prayers';

/**
 * The altars with a Pray-at option in the 435 cache: churches and chapels across the free world. The ancient altar
 * in the Jaldraocht pyramid (6552) changes the spellbook instead (`spellbook.plugin.ts`).
 */
const ALTARS = ['rs:object/409', 'rs:object/2640', 'rs:object/4008', 'rs:object/8749', 'rs:object/10639', 'rs:object/10640'];

/**
 * The player's praying animation.
 */
const PRAY = 645;

const pray: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:prayer_altar',
    hooks: [{ type: 'object_interaction', objectIds: ALTARS, options: 'pray-at', walkTo: true, handler: pray }],
};

export default plugin;
