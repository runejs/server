import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { GOBLIN_MAIL, QUEST_ID, searchedCrates } from './stages';

/**
 * The goblin village's part in the rework: three crates with a goblin mail each (the third atop the watchtower, whose
 * ladder is the ladders plugin's).
 *
 * Crates (the OSRS transcript's lines): each gives one goblin mail per player, ever, as the 435
 * cache's gobdip_crate1/2/3_searched bits of varp 62 keep it; 2009scape's 500-tick timer per crate is its own. They
 * can be searched before the quest starts, as in 2009scape.
 */
export const searchCrate: objectInteractionActionHandler = async ({ player, object }) => {
    const searched = searchedCrates(player);
    if (searched.includes(object.objectId)) {
        // "but but" is the game's own (the OSRS transcript)
        await dialogue([player], [text => `You search the crate, but but find nothing of interest.`]);
        return;
    }
    const quest = player.getQuest(QUEST_ID);
    quest.metadata.searchedCrates = [...searched, object.objectId];
    player.sendQuestVarps(QUEST_ID);
    giveOrDrop(player, { itemId: gameId(GOBLIN_MAIL), amount: 1 });
    // A recording's (OSRS, revision 240), as the TSPS project wrote it down (GoblinDiplomacy.Quest.js)
    player.playSound('rs:sound/pick');
    // wsmyzUKOY14 (2013, the game of August 2007) 1:24.7, 2:16.7 and 2:35.3; "goblin mail in the crate" is OSRS's
    await dialogue([player], [item => [GOBLIN_MAIL, `You find some goblin armour.`]]);
};
