import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { DRAIN_WATER, DrainKey, PRYSIN_KEY, QUEST_ID, drainKeyOf, huntingKeys, stageOf } from './stages';

/**
 * Prysin's key, down the drain outside the palace kitchen (2843) and washed into the sewer below (17431): the OSRS
 * wiki transcript's lines, which 2009scape's DSlayerDrainPlugin and DemonSlayerPlugin have too; the bucket's pour is
 * 2009scape's (human_pickupfloor). Both locs show the key by varbit 2568, so the key is the player's own, where
 * 2004scape left a shared ground item in the sewer.
 */
const POUR_ANIMATION = 827;
/** The water going down, and the key's clink, both with the pour (OSRS recording 1723, t10678). */
const DRAIN_SOUND = 'rs:sound/ds_drain';
const KEY_FALLS_SOUND = 'rs:sound/ds_key_fall';

const keyState = (player: Player): number => drainKeyOf(player.getQuest(QUEST_ID), player);

const nothingHere = (player: Player): void => {
    player.sendMessage('Nothing interesting seems to have been dropped down here today.');
};

export const searchDrain: objectInteractionActionHandler = async ({ player }) => {
    if (!huntingKeys(stageOf(player)) || keyState(player) !== DrainKey.inDrain) {
        nothingHere(player);
        return;
    }
    await dialogue(
        [player],
        [
            player => [Mood.neutral, `That must be the key Sir Prysin dropped.`],
            player => [
                Mood.neutral,
                `I don't seem to be able to reach it. I wonder if I can dislodge it somehow. That way it may go down into the sewers.`,
            ],
        ],
    );
};

export const pourIntoDrain: itemOnObjectActionHandler = async ({ player, item }) => {
    const [, emptied] = Object.entries(DRAIN_WATER).find(([full]) => gameId(full) === item.itemId) ?? [];
    const slot = player.inventory.findIndex(item.itemId);
    if (!emptied || slot === -1) {
        return;
    }
    // Emptied where it lies
    player.inventory.set(slot, { itemId: gameId(emptied), amount: 1 });
    player.playAnimation(POUR_ANIMATION);
    player.sendMessage('You pour the liquid down the drain.');
    player.playSound(DRAIN_SOUND);
    if (!huntingKeys(stageOf(player)) || keyState(player) !== DrainKey.inDrain) {
        return;
    }
    player.playSound(KEY_FALLS_SOUND);
    player.getQuest(QUEST_ID).metadata.keyWashed = true;
    player.sendQuestVarps(QUEST_ID);
    await dialogue(
        [player],
        [player => [Mood.neutral, `OK, I think I've washed the key down into the sewer. I'd better go down and get it!`]],
    );
};

export const takeSewerKey: objectInteractionActionHandler = async ({ player }) => {
    if (keyState(player) !== DrainKey.inSewer) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage('Not enough inventory space.');
        return;
    }
    player.giveItem(PRYSIN_KEY);
    // OSRS, 1704 t547
    player.playSound('rs:sound/pick2');
    delete player.getQuest(QUEST_ID).metadata.keyWashed;
    player.sendQuestVarps(QUEST_ID);
    await dialogue([player], [item => [PRYSIN_KEY, `You pick up an old rusty key.`]]);
};
