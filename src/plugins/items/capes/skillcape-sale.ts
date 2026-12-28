import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Mood } from '@plugins/quests/mesanim';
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

/** "Cape of Accomplishment", of 18 October 2006 as the capes: in the tick of the master's last words (OSRS, 1040 t197, 1506 t1275, 3129 t1408). */
const JINGLE = 'rs:jingle_231';

/** Takes the price and gives the cape (trimmed with a second 99) and the hood, to its jingle; the caller has checked both. */
export const sellSkillcape = (player: Player, skill: SkillName, hood: string): void => {
    const cape = SKILL_CAPES[skill];
    payCoins(player, SKILLCAPE_PRICE);
    player.giveItem(skillsMastered(player) > 1 && cape.trimmed ? cape.trimmed : cape.untrimmed);
    player.giveItem(gameId(hood));
    player.music.jingle(JINGLE);
};

/** Whether the player has this skill's cape, trimmed or not, carried or worn. */
export const ownsSkillcape = (player: Player, skill: SkillName): boolean => {
    const cape = SKILL_CAPES[skill];
    const ids = [cape.untrimmed, cape.trimmed].filter((key): key is string => !!key).map(key => gameId(key));
    return ids.some(id => player.inventory.has(id) || player.equipment.has(id));
};

/**
 * The end of a sale in talk, once the player has said yes: the cape and hood with the master's own last words, or the refusal for
 * too few coins, then for too little room. The faces are recorded (OSRS cap3131).
 *
 * UNVERIFIED (MR-36): the refusals are OSRS's, recorded for the coins and its wiki's for the room; no film of 2006-07 shows one. A
 * film of a master turning a player away would settle them.
 */
export const closeSkillcapeSale = async (
    player: Player,
    npc: Npc,
    sale: { skill: SkillName; hood: string; farewell: string; noRoom?: string },
): Promise<void> => {
    const participants = [player, { npc, key: 'master' }];
    if (!canAffordSkillcape(player)) {
        await dialogue(participants, [
            player => [Mood.sad, `But, unfortunately, I don't have enough money with me.`],
            master => [Mood.neutral, `Well, come back and see me when you do.`],
        ]);
        return;
    }
    if (!hasRoomForSkillcape(player)) {
        const noRoom =
            sale.noRoom ??
            `Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`;
        await dialogue(participants, [master => [Mood.neutral, noRoom]]);
        return;
    }
    sellSkillcape(player, sale.skill, sale.hood);
    await dialogue(participants, [master => [Mood.happy, sale.farewell]]);
};
