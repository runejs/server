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
 * gauge. 2009scape's DraynorManorPlugin, ManorFountainDialogue and PoisonFountainListener for the lines and timings,
 * 2004scape's quest_haunted for what 2009scape leaves out, the OSRS wiki's transcript for the fish food.
 */

const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

const say = (player: Player, mood: Emote, line: string): Promise<boolean> => dialogue([player], [player => [mood, line]]);

const DIG_ANIMATION = 830;
/** human_pickpocket: a hand in the fountain, or the food poured in. */
const FOUNTAIN_ANIMATION = 881;
const FISH_SWIM_SOUND = 'rs:sound/fish_swim';
/** 2009scape locks the player for the dig. */
const DIG_TICKS = 3;

/**
 * The compost heap: dug through with a spade, carried (2009scape's Search) or used on it (2004scape's), for the
 * closet key; a player who has the key already finds nothing.
 */
const dig = async (player: Player): Promise<void> => {
    player.playAnimation(DIG_ANIMATION);
    player.sendMessage('You dig through the compost...');
    await player.delayManager.applyDelay(DIG_TICKS);
    if (player.inventory.has(CLOSET_KEY)) {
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
    dealDamage(player, { damage: 1 });
    await pDelay(player, 0);
    await say(player, Mood.confused, `... and a lot of piranhas! I can't get the gauge out.`);
};

/** Something sprinkled on the water: Jagex's ernest_sprinkle. */
// UNVERIFIED (CQ-26): that it is heard with the pour; the cache only names it. A video with its sound would settle it.
const SPRINKLE_SOUND = 'rs:sound/ernest_sprinkle';

/**
 * The poisoned food poured in: the piranhas eat it and die, a line a tick (2009scape's pulse). Poured in again it says
 * the same, as in Lost City 377 (quest_haunted.rs2).
 */
export const poisonedFoodOnFountain: itemOnObjectActionHandler = async ({ player }) => {
    if (player.removeFirstItem(POISONED_FISH_FOOD) === -1) {
        return;
    }
    player.playAnimation(FOUNTAIN_ANIMATION);
    player.playSound(SPRINKLE_SOUND);
    player.sendMessage('You pour the poisoned fish food into the fountain.');
    player.getQuest(QUEST_ID).metadata.fountainPoisoned = true;
    await player.delayManager.applyDelay(2);
    player.sendMessage('The piranhas start eating the food...');
    await player.delayManager.applyDelay(1);
    player.sendMessage('... then die and float to the surface.');
};

/**
 * Plain fish food feeds them (the OSRS wiki's transcript, its lines only; that the food is used up is a guess from
 * its "pour"). Once they are dead it does nothing, as any food but the poisoned in Lost City 377.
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
    await player.delayManager.applyDelay(2);
    player.sendMessage('The piranhas start eating the food...');
    await player.delayManager.applyDelay(1);
    player.sendMessage('Now they seem hungrier than ever!');
};
