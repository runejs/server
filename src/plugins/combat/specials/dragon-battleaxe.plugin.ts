import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { baseLevelOf, setStat } from '../core/effects';
import { registerInstantSpecial } from '../core/specials';

/**
 * Rampage: the whole bar, at the click. Attack, Defence, Ranged and Magic each lose a tenth of their current
 * level, and Strength rises over its base by ten plus a quarter of everything lost. The shout of
 * "Raarrrrrgggggghhhhhhh!" waits on a server chat encoder (COMBAT-GAPS.md gap 20).
 */
const ANIMATION = 1056;
const GRAPHIC = 246;
const DRAINED = ['attack', 'defence', 'ranged', 'magic'] as const;
const DRAIN = 0.1;
const BOOST_BASE = 10;

const rampage = (player: Player): void => {
    player.playAnimation(ANIMATION);
    player.playGraphics({ id: GRAPHIC, delay: 0, height: 0 });
    let lost = 0;
    for (const skill of DRAINED) {
        const current = player.skills.get(skill).level;
        const drain = Math.floor(current * DRAIN);
        lost += drain;
        setStat(player, skill, current - drain);
    }
    const boosted = baseLevelOf(player, 'strength') + BOOST_BASE + Math.floor(lost / 4);
    if (player.skills.strength.level < boosted) {
        setStat(player, 'strength', boosted);
    }
};

registerInstantSpecial('rs:dragon_battleaxe', rampage);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_battleaxe',
    hooks: [],
};

export default plugin;
