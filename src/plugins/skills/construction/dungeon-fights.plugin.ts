import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { setFightGround } from '@plugins/combat/core/pvp-terms';
import { modeOf, watchDungeons } from './dungeon';
import { type Home, homeOf } from './home';
import { watchHouses } from './visits';

/**
 * Players against each other in a house's dungeon in PvP mode: "you can attack players in the house to slow their efforts down. You will not be 'skulled'" (Jagex's
 * manual, article 2572, 28 August 2006), and whoever dies has lost nothing and is before the house's portal, as in any part of a house. The option is on the
 * others below ground alone, and taken away on the way up (OSRS, rsprox 2860 ticks 208 to 241).
 */
const NAME = 'rs:house_dungeon_fights';
const OPTION = 'Attack';

const isBelow = (home: Home, player: Player): boolean => homeOf(player) === home && home.placeOf(player.position).level < 0;
const fighting = new Set<Player>();

const setFighting = (player: Player, fights: boolean): void => {
    if (fighting.has(player) === fights) {
        return;
    }
    if (fights) {
        fighting.add(player);
    } else {
        fighting.delete(player);
    }
    player.showPlayerOption(OPTION, fights);
};

setFightGround(NAME, (player, other) => {
    const home = homeOf(player);
    return home && home.manned && modeOf(home) === 'pvp' && isBelow(home, player) && isBelow(home, other) ? { allowed: true } : undefined;
});

watchDungeons({
    tick: home => home.instance.players.forEach(player => setFighting(player, modeOf(home) === 'pvp' && isBelow(home, player))),
    rests: home => home.instance.players.forEach(player => setFighting(player, false)),
});
watchHouses({ out: player => setFighting(player, false) });

export default { pluginId: NAME, hooks: [] } satisfies ContentPlugin;
