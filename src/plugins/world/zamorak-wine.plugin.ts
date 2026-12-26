import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { drainStat } from '@plugins/combat/core/effects';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { setPickupRule } from '@plugins/items/item-rules';

/** The bottle on the altar of the Chaos Temple by Goblin Village, the only one that is guarded. */
const WINE = { x: 2930, y: 3515, level: 0 };
/** The monks within so many tiles of the temple's middle. */
const TEMPLE = { x: 2934, y: 3516, reach: 5 };
/** The stronger monk first: he is the one who shouts. */
const MONKS = ['rs:monk_of_zamorak:189', 'rs:monk_of_zamorak'];
const DRAINED = ['attack', 'strength', 'defence', 'ranged', 'magic'] as const;
/** Jagex's zamorak_flame, and the sound of that name, as OSRS records the two (3243 t5175, 6 of 6). */
const FLAME = 78;
const FLAME_SOUND = 'rs:sound/zamorak_flame';

const monksAround = (player: Player): Npc[] => {
    const apart = (npc: Npc) => Math.max(Math.abs(npc.position.x - TEMPLE.x), Math.abs(npc.position.y - TEMPLE.y));
    return MONKS.flatMap(key =>
        activeWorld
            .findNpcsByKey(key, player.instance.instanceId)
            .filter(npc => npc.exists && !isDying(npc) && npc.position.level === WINE.level && apart(npc) <= TEMPLE.reach)
            .sort((one, other) => apart(one) - apart(other)),
    );
};

/**
 * Taking the Wine of Zamorak by hand (Lost City 377's wine_of_zamorak.rs2, from videos): Zamorak burns the thief for a
 * twentieth of their Hitpoints and one, their fighting levels drop, and the monks around set upon them and keep the wine.
 * With no monk near it is theirs. Telekinetic Grab takes it unpunished, which is what the spell is for here.
 */
export const wineGuarded = (player: Player, _itemId: number, { itemId, position }: WorldItem): string[] | undefined => {
    if (itemId !== gameId('rs:wine_of_zamorak') || position.x !== WINE.x || position.y !== WINE.y || position.level !== WINE.level) {
        return undefined;
    }
    player.sendMessage('STOP STEALING MY WINE! GAH!');
    player.playGraphics({ id: FLAME, height: 0 });
    player.playSound(FLAME_SOUND);
    dealDamage(player, { damage: Math.floor(player.skills.hitpoints.level / 20) + 1 });
    for (const skill of DRAINED) {
        drainStat(player, skill, 1, 5);
    }
    const monks = monksAround(player);
    if (monks.length === 0) {
        return undefined;
    }
    monks[0].say("Hands off Zamorak's wine!");
    for (const monk of monks.filter(each => combatStateOf(each).target !== player)) {
        turnOn(monk, player);
    }
    return [];
};

setPickupRule('zamorak-wine', wineGuarded);

export default { pluginId: 'rs:zamorak_wine', hooks: [] };
