import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { baseLevelOf, setStat } from '../core/effects';
import { registerInstantSpecial } from '../core/specials';

/**
 * Sanctuary: the whole bar for eight levels of Defence over the base, at the click rather than on a swing, from
 * the special attacks of 14 June 2004. A second use does not stack. The player's shout of "For Camelot!" waits
 * on a server chat encoder (COMBAT-GAPS.md gap 20).
 */
const ANIMATION = 1168;
const GRAPHIC = 247;
export const SANCTUARY_BOOST = 8;

const sanctuary = (player: Player): void => {
    player.playAnimation(ANIMATION);
    player.playGraphics({ id: GRAPHIC, delay: 0, height: 0 });
    const boosted = baseLevelOf(player, 'defence') + SANCTUARY_BOOST;
    if (player.skills.defence.level < boosted) {
        setStat(player, 'defence', boosted);
    }
};

registerInstantSpecial('rs:excalibur', sanctuary);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_excalibur',
    hooks: [],
};

export default plugin;
