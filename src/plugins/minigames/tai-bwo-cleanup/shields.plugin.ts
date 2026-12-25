import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { hitpointsOf, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { baseLevelOf, drainCurrentStat } from '@plugins/combat/core/effects';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * The Broodoo shields: a victim's mask, two snakeskins and eight nails, for level 35 in Crafting, and ten spells in each. One blow in ten
 * that lands on its bearer has it lower a stat of whoever struck it, by 1 and then by a twentieth of what is left, if they are close by,
 * have over half of their hitpoints, and the stat is at its own level (Jagex's Knowledge Base, article 1987; the 100 experience and the
 * hammer are the OSRS wiki's). A spell spent is off the number in its name, and with the last it is a plain shield.
 *
 * UNVERIFIED (CW-107): what is seen and heard as it casts, put together from the 435's own by Jagex's names (tbw_broodoo_shield_block,
 * tbw_shield_attack and the three tbw_shield_impact), and the lines as one is made or cannot be. A film or a recording would settle it.
 */
interface Shield {
    mask: string;
    /** From ten spells to none. */
    charged: string[];
    lowers: 'attack' | 'strength' | 'defence';
    impact: number;
}
const SPELLS = 10;
const kind = (first: number | null): string[] =>
    Array.from({ length: SPELLS + 1 }, (_, spent) => {
        const name = spent === SPELLS ? 'rs:broodoo_shield' : `rs:broodoo_shield_${SPELLS - spent}`;
        return first === null ? name : `${name}:${first + 2 * spent}`;
    });
export const SHIELDS: Shield[] = [
    { mask: 'rs:tribal_mask', charged: kind(null), lowers: 'defence', impact: 429 },
    { mask: 'rs:tribal_mask:6337', charged: kind(6237), lowers: 'strength', impact: 430 },
    { mask: 'rs:tribal_mask:6339', charged: kind(6259), lowers: 'attack', impact: 431 },
];

const ONE_IN = 10;
// UNVERIFIED (MT-64), heard in no recording and on no film: TBCU_broodoo by Jagex's name for the sound alone.
const CASTS = { animation: 2403, graphic: 428, sound: 'rs:sound/tbcu_broodoo' };
const CLOSE_BY = 1;
const LOWERED = { constant: 1, percent: 5 };

const mayBeLowered = (bearer: Player, enemy: Actor, stat: Shield['lowers']): boolean => {
    const apart = Math.max(Math.abs(enemy.position.x - bearer.position.x), Math.abs(enemy.position.y - bearer.position.y));
    const reach = CLOSE_BY + (isNpc(enemy) ? enemy.size - 1 : 0);
    return (
        !isDying(enemy) &&
        apart <= reach &&
        hitpointsOf(enemy) * 2 > maxHitpointsOf(enemy) &&
        enemy.skills.get(stat).level === baseLevelOf(enemy, stat)
    );
};

const struck: combatHitActionHandler = ({ hit, source, target }) => {
    const bearer = target as Player;
    if (!source || hit.recoil || hit.damage <= 0 || hitpointsOf(bearer) <= 0) {
        return;
    }
    const held = bearer.getEquippedItem('off_hand');
    const shield = held && SHIELDS.find(({ charged }) => charged.slice(0, SPELLS).some(key => gameId(key) === held.itemId));
    if (!shield || !mayBeLowered(bearer, source, shield.lowers) || randomBetween(1, ONE_IN) !== 1) {
        return;
    }
    const spent = shield.charged.findIndex(key => gameId(key) === held.itemId) + 1;
    bearer.equipment.set(equipmentIndex('off_hand'), { itemId: gameId(shield.charged[spent]), amount: 1 });
    bearer.equipmentChanged();
    bearer.playAnimation(CASTS.animation);
    bearer.playGraphics({ id: CASTS.graphic, height: 0, delay: 0 });
    bearer.playSound(CASTS.sound);
    source.playGraphics({ id: shield.impact, height: 0, delay: 0 });
    drainCurrentStat(source, shield.lowers, LOWERED.constant, LOWERED.percent);
};

const MAKES = { level: 35, xp: 100, skins: 2, nails: 8 };
const SKIN = 'rs:snakeskin';
const HAMMER = 'rs:hammer';
const NAILS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamantite', 'rune'].map(metal => `rs:${metal}_nails`);

const nailSlot = (player: Player): number =>
    NAILS.map(key => player.inventory.findIndex(gameId(key))).find(
        slot => slot !== -1 && player.inventory.amountInStack(slot) >= MAKES.nails,
    ) ?? -1;

const make = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    const shield = SHIELDS.find(({ mask }) => [usedItem.itemId, usedWithItem.itemId].includes(gameId(mask)));
    if (!shield) {
        return;
    }
    if (player.skills.getLevel('crafting') < MAKES.level) {
        player.sendMessage(`You need a Crafting level of ${MAKES.level} to make a broodoo shield.`);
        return;
    }
    const nails = nailSlot(player);
    const skins = player.inventory.findAll(gameId(SKIN)).slice(0, MAKES.skins);
    if (!player.inventory.has(gameId(HAMMER)) || nails === -1 || skins.length < MAKES.skins) {
        player.sendMessage('You need a hammer, two snakeskins and eight nails to make a broodoo shield.');
        return;
    }
    const { itemId, amount } = player.inventory.items[nails]!;
    if (player.removeFirstItem(shield.mask) === -1) {
        return;
    }
    skins.forEach(slot => player.removeItem(slot));
    if (amount === MAKES.nails) {
        player.removeItem(nails);
    } else {
        player.inventory.set(nails, { itemId, amount: amount - MAKES.nails });
    }
    giveOrDrop(player, { itemId: gameId(shield.charged[0]), amount: 1 });
    player.skills.addExp('crafting', MAKES.xp);
    player.sendMessage('You make a broodoo shield.');
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_shields',
    hooks: [
        { type: 'combat_hit', targets: 'player', handler: struck },
        {
            type: 'item_on_item',
            items: SHIELDS.flatMap(({ mask }) => [HAMMER, SKIN, ...NAILS].map(with_ => ({ item1: gameId(mask), item2: gameId(with_) }))),
            handler: make,
        },
    ],
};

export default plugin;
