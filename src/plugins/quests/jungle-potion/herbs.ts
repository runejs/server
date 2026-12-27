import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';
import { HERBS, type HerbName, foundAt, setStage, stageOf } from './stages';

/** Where each herb grows, and what is said of it: quest_junglepotion.rs2. They are found at any later time as well, the quest done too. */
interface Growth {
    herb: HerbName;
    searched: string;
    /** What it looks like without the herb; nothing else for the wall. */
    picked?: number;
    tooEarly: string;
}

export const GROWTHS: Record<number, Growth> = {
    2575: { herb: 'snakeWeed', searched: 'vine', picked: 2576, tooEarly: 'Unfortunately, you find nothing of interest.' },
    2577: { herb: 'ardrigal', searched: 'palm', picked: 2578, tooEarly: 'You find nothing of significance.' },
    2579: { herb: 'sitoFoil', searched: 'scorched earth', picked: 2580, tooEarly: 'You find nothing of significance.' },
    2581: { herb: 'volenciaMoss', searched: 'rock', picked: 2582, tooEarly: 'You find nothing of significance.' },
    // UNVERIFIED (CQ-107): the wall is searched without a movement, as in Lost City. Our cache has three for it, human_pick_wall_start, _middle and
    // _end (2096 to 2098); a film or a recording of a search would tell their ticks
    2583: { herb: 'roguesPurse', searched: 'wall', tooEarly: 'Unfortunately, you find nothing of interest.' },
};

/**
 * Recorded of the vine, 99 ticks, eight of eight (1148 t1867 to 1966), and of the scorched earth (3030 t1750 to 1849), where the line, the herb, its
 * box and the bare earth come in one tick; the palm's and the rock's by the same length in Lost City.
 */
const GROWS_BACK = standsFor(100);

/** Searching a vine: eight times recorded, all alike (1148 from t1857, 1875 from t12434). */
const VINE = 2575;
const SEARCHES_VINE = 2094;
const VINE_TICKS = 10;
const VINE_SOUND = 'rs:sound/search_vine';

const searchesVine = async (player: Player): Promise<boolean> => {
    player.playAnimation(SEARCHES_VINE);
    player.playSound(VINE_SOUND);
    return waitsThere(player, VINE_TICKS - 1);
};

const pick = (player: Player, object: LandscapeObject, { herb, picked }: Growth): void => {
    const { unidentified, wantedAt } = HERBS[herb];
    const isVine = object.objectId === VINE;
    if (!player.inventory.hasSpace()) {
        void dialogue([player], [item => [unidentified, 'You find a herb, but you have no place to store it in your inventory.']]);
        return;
    }
    if (stageOf(player) === wantedAt) {
        setStage(player, foundAt(HERBS[herb]));
    }
    player.giveItem(gameId(unidentified));
    // Another may have found theirs on it meanwhile
    if (picked && stageStillThere(player.instance, object)) {
        void showStage(player.instance, object, picked, GROWS_BACK);
    }
    if (isVine) {
        player.playSound(VINE_SOUND);
    }
    void dialogue([player], [item => [unidentified, 'You find a herb.']]);
};

export const searchForHerb: objectInteractionActionHandler = async ({ player, object }) => {
    const growth = GROWTHS[object.objectId];
    if (stageOf(player) < HERBS[growth.herb].wantedAt) {
        player.sendMessage(growth.tooEarly);
        return;
    }
    player.sendMessage(`You search the ${growth.searched}...`);
    if (object.objectId === VINE && !(await searchesVine(player))) {
        return;
    }
    pick(player, object, growth);
};
