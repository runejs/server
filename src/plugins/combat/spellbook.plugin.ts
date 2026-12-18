import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setSpellbook, showSpellbook, spellbookOf } from './core/spellbook';

/**
 * The ancient altar in the Jaldraocht pyramid, and the praying animation at it.
 */
const ANCIENT_ALTAR = 'rs:object/6552';
const PRAY = 645;

/**
 * Praying at the ancient altar turns the player's mind to the Ancient Magicks, or back. 2006 asked for Desert
 * Treasure first; that quest is not built, so the altar asks for nothing.
 */
const pray: objectInteractionActionHandler = ({ player }) => {
    player.playAnimation(PRAY);
    if (spellbookOf(player) === 'ancient') {
        setSpellbook(player, 'standard');
        player.sendMessage('You feel a strange drain upon your memory...');
    } else {
        setSpellbook(player, 'ancient');
        player.sendMessage('You feel a strange wisdom fill your mind...');
    }
};

/**
 * The magic tab shows the book the player left with.
 */
const onLogin: playerInitActionHandler = ({ player }) => {
    if (spellbookOf(player) === 'ancient') {
        showSpellbook(player);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:spellbook',
    hooks: [
        { type: 'object_interaction', objectIds: ANCIENT_ALTAR, options: 'pray-at', walkTo: true, handler: pray },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
