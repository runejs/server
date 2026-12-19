import type { QuestJournalHandler } from '@engine/config/quest-config';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';

const BALLS_WANTED = 20;
const STARTED = 1;

/** 2009scape's SheepShearer journal: what is still to collect counts the balls already carried. */
export const SHEEP_SHEARER_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Farmer Fred')} at his ${red('farm')} just a little way ${red('North West of Lumbridge')}`,
    ),
    [STARTED]: (player: Player) => {
        const given = (player.getQuest('rs:sheep_shearer').progress as number) - STARTED;
        const carried = player.inventory.findAll(gameId('rs:ball_of_wool')).length;
        const toCollect = Math.max(0, BALLS_WANTED - given - carried);
        return journal(
            done(`I asked Farmer Fred, near Lumbridge, for a quest. Fred said he'd pay me for shearing his sheep for him!`),
            toCollect === 0
                ? `I have enough ${red('balls of wool')} to give ${red('Fred')} and get my ${red('reward money!')}`
                : `I need to collect ${toCollect} more ${red('balls of wool.')}`,
        );
    },
    complete: journal(done(`I brought Farmer Fred 20 balls of wool, and he paid me for it!`), QUEST_COMPLETE),
};
