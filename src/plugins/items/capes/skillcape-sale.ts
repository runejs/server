import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { SKILL_CAPES } from './skillcape-keys';

/**
 * Selling a skillcape, as the skill masters did from 18 Oct 2006 ("Capes of Achievement"): 99,000 coins for the cape
 * and its hood, two inventory slots, and the trimmed cape for a player who has a second 99 (2009scape's
 * Skillcape.purchase, 2009 game). The masters' own words around it are theirs.
 */
export const SKILLCAPE_PRICE = 99_000;

/** How many skills the player has at 99, by experience (a boost does not count). */
export const skillsMastered = (player: Player): number =>
    player.skills.values.filter(value => player.skills.getLevelForExp(value.exp) >= 99).length;

export const isMaster = (player: Player, skill: SkillName): boolean => player.skills.getLevelForExp(player.skills.get(skill).exp) >= 99;

export const canAffordSkillcape = (player: Player): boolean => coinsHeld(player) >= SKILLCAPE_PRICE;

/** The cape and the hood need a slot each. */
export const hasRoomForSkillcape = (player: Player): boolean => player.inventory.getOpenSlotCount() >= 2;

/** Takes the price and gives the cape (trimmed with a second 99) and the hood; the caller has checked both. */
export const sellSkillcape = (player: Player, skill: SkillName, hood: string): void => {
    const cape = SKILL_CAPES[skill];
    payCoins(player, SKILLCAPE_PRICE);
    player.giveItem(skillsMastered(player) > 1 && cape.trimmed ? cape.trimmed : cape.untrimmed);
    player.giveItem(gameId(hood));
};

/** Whether the player has this skill's cape, trimmed or not, carried or worn. */
export const ownsSkillcape = (player: Player, skill: SkillName): boolean => {
    const cape = SKILL_CAPES[skill];
    const ids = [cape.untrimmed, cape.trimmed].filter((key): key is string => !!key).map(key => gameId(key));
    return ids.some(id => player.inventory.has(id) || player.equipment.has(id));
};
