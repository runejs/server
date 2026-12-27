import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { CLOSET_KEY, FISH_FOOD, POISON, POISONED_FISH_FOOD, PRESSURE_GAUGE, QUEST_ID, SPADE, fountainPoisoned, stageOf } from './stages';

/**
 * The manor's grounds: the compost heap that hides the closet key, and the fountain whose piranhas guard the pressure
 * gauge. 2009scape's DraynorManorPlugin, ManorFountainDialogue and PoisonFountainListener for the lines, Lost City 377's
 * quest_haunted for the timings and for what 2009scape leaves out, the OSRS wiki's transcript for the fish food.
 */

const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

const say = (player: Player, mood: Emote, line: string): Promise<boolean> => dialogue([player], [player => [mood, line]]);

const DIG_ANIMATION = 830;
const DIG_SOUND = 'rs:sound/digspade';
/** human_pickpocket: a hand in the fountain, or the food poured in. */
const FOUNTAIN_ANIMATION = 881;
const FISH_SWIM_SOUND = 'rs:sound/fish_swim';
/** p_delay(2) between the digging and what comes of it (Lost City 377). */
const DIGGING = 2;

/**
 * The compost heap: dug through with a spade, carried (2009scape's Search) or used on it (2004scape's), for the
 * closet key; a player who has the key already finds nothing.
 *
 * UNVERIFIED (ST-14): nor does one who has finished the quest: Lost City 377's. OSRS's transcript has the key found and not when. A film of the
 * heap dug afterwards would settle it.
 */
const dig = async (player: Player): Promise<void> => {
    player.playAnimation(DIG_ANIMATION);
    player.playSound(DIG_SOUND);
    player.sendMessage('You dig through the compost...');
    await pDelay(player, DIGGING);
    if (player.inventory.has(CLOSET_KEY) || stageOf(player) === 'complete') {
        player.sendMessage('... but you find nothing of interest.');
        return;
    }
    player.sendMessage('... and find a small key.');
    giveOrDrop(player, { itemId: gameId(CLOSET_KEY), amount: 1 });
};

export const searchCompost: objectInteractionActionHandler = async ({ player }) => {
    if (!player.inventory.has(SPADE)) {
        await say(player, Mood.angry, `I'm not looking through that with my hands!`);
        return;
    }
    await dig(player);
};

export const spadeOnCompost: itemOnObjectActionHandler = ({ player }) => dig(player);

/** Poison on the fish food, either way round (2004scape's `@poison_fish_food`). */
export const poisonFishFood: itemOnItemActionHandler = ({ player }) => {
    if (player.removeFirstItem(FISH_FOOD) === -1 || player.removeFirstItem(POISON) === -1) {
        return;
    }
    player.giveItem(POISONED_FISH_FOOD);
    player.sendMessage('You poison the fish food.');
};

/**
 * Searching the fountain: the gauge lies among the piranhas, which bite until they are poisoned. A player who has the
 * gauge, or has finished the quest, sees only the dead fish (2004scape's check; 2009scape gives the gauge again only
 * to a player who no longer carries it, as here).
 */
export const searchFountain: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(FOUNTAIN_ANIMATION);
    player.playSound(FISH_SWIM_SOUND);
    await pDelay(player, 0);
    if (player.inventory.has(PRESSURE_GAUGE) || stageOf(player) === 'complete') {
        await say(player, Mood.neutral, `It's full of dead fish!`);
        return;
    }
    await say(player, Mood.quiz, `There seems to be a pressure gauge in here...`);
    if (fountainPoisoned(player)) {
        await say(player, Mood.neutral, `... and a lot of dead fish.`);
        player.sendMessage('You get the pressure gauge from the fountain.');
        giveOrDrop(player, { itemId: gameId(PRESSURE_GAUGE), amount: 1 });
        return;
    }
    player.sendMessage('Something in the water bites you.');
    player.forceChat('Ow!');
    dealDamage(player, { damage: 1, atOnce: true });
    await pDelay(player, 0);
    await say(player, Mood.confused, `... and a lot of piranhas! I can't get the gauge out.`);
};

/**
 * Something sprinkled on the water, and the piranhas coming for it two ticks later: Jagex's ernest_sprinkle, faint, and fish_swim on
 * a film of 25 February 2013 (SLogUIAyXc0, 11:37.6 and 11:38.8).
 */
const SPRINKLE_SOUND = 'rs:sound/ernest_sprinkle';

const startEating = (player: Player): void => {
    player.playSound(FISH_SWIM_SOUND);
    player.sendMessage('The piranhas start eating the food...');
};

/**
 * The poisoned food poured in: the piranhas eat it and die, line by line as in Lost City 377 (quest_haunted.rs2), which says
 * the same when it is poured in again.
 */
export const poisonedFoodOnFountain: itemOnObjectActionHandler = async ({ player }) => {
    if (player.removeFirstItem(POISONED_FISH_FOOD) === -1) {
        return;
    }
    player.playAnimation(FOUNTAIN_ANIMATION);
    player.playSound(SPRINKLE_SOUND);
    player.sendMessage('You pour the poisoned fish food into the fountain.');
    player.getQuest(QUEST_ID).metadata.fountainPoisoned = true;
    await pDelay(player, 1);
    startEating(player);
    await pDelay(player, 2);
    player.sendMessage('... then die and float to the surface.');
};

/**
 * Plain fish food feeds them (the OSRS wiki's transcript, its lines only; that the food is used up is a guess from
 * its "pour"). Once they are dead it does nothing, as any food but the poisoned in Lost City 377.
 *
 * UNVERIFIED (ST-15): anything else used on the fountain does nothing either, by Lost City 377; in OSRS's transcript "Something in the water
 * bites you." A film of it would settle it.
 */
export const fishFoodOnFountain: itemOnObjectActionHandler = async ({ player }) => {
    if (fountainPoisoned(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    // UNVERIFIED (CQ-9): that the food is used up; the OSRS transcript has only the lines.
    if (player.removeFirstItem(FISH_FOOD) === -1) {
        return;
    }
    player.playAnimation(FOUNTAIN_ANIMATION);
    player.playSound(SPRINKLE_SOUND);
    player.sendMessage('You pour the fish food into the fountain.');
    await pDelay(player, 1);
    startEating(player);
    await pDelay(player, 2);
    player.sendMessage('Now they seem hungrier than ever!');
};

/** Nothing is filled here, piranhas or none. */
export const vesselOnFountain: itemOnObjectActionHandler = async ({ player }) => {
    if (!fountainPoisoned(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    // UNVERIFIED (CQ-121): both games, so of August 2007, for a vessel by Old School's page; Lost City 377 has nothing for it
    await say(player, Mood.neutral, `I don't think I want to use that water any more.`);
};
