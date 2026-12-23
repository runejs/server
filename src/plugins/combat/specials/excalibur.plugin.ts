import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { baseLevelOf, setStat } from '../core/effects';
import { type SpecialShow, registerInstantSpecial, showSpecial } from '../core/specials';

/**
 * Sanctuary: the whole bar for eight levels of Defence over the base, at the click rather than on a swing, from
 * the special attacks of 14 June 2004, with the wielder's shout. A second use does not stack.
 */
const SHOW: SpecialShow = { animation: 1168, graphic: 247, height: 0, sound: 2539 };
export const SANCTUARY_BOOST = 8;
const SHOUT = 'For Camelot!';

const sanctuary = (player: Player): void => {
    showSpecial(player, null, SHOW);
    player.forceChat(SHOUT);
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
