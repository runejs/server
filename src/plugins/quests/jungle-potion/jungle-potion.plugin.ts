import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { villagersReturn } from '@plugins/minigames/tai-bwo-cleanup/favour';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { climbHandHolds, searchRocks } from './cave';
import { GROWTHS, searchForHerb } from './herbs';
import { JUNGLE_POTION_JOURNAL } from './journal';
import { QUEST_ID, jungleVarps } from './stages';
import { talkToTrufitus, useOnTrufitus } from './trufitus';

const TRUFITUS = 'rs:trufitus';
const REWARD_XP = 775;
const ROCKS = 2584;
const HAND_HOLDS = 2585;
/** A vine is searched a tick after one has come to a stop by it (1148 t1857), the rocks at once (73 t2634). */
const VINE = 2575;

const click = (
    ids: number[],
    options: string,
    handler: objectInteractionActionHandler,
    more: Partial<ObjectInteractionActionHook> = {},
): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds: ids.map(id => `rs:object/${id}` as const),
    options,
    walkTo: true,
    handler,
    ...more,
});

export default {
    pluginId: 'rs:jungle_potion',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 81,
            name: 'Jungle Potion',
            points: 1,
            journalHandler: JUNGLE_POTION_JOURNAL,
            varps: jungleVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot, kept 5 February 2007
                    rewardText: ['775 Herblore XP'],
                    itemId: gameId('rs:marrentill'),
                    modelZoom: 200,
                    // UNVERIFIED (CQ-107): nobody has heard which of the three it is. A film of the scroll would settle it
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('herblore', REWARD_XP);
                    villagersReturn(player);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(TRUFITUS, QUEST_ID, talkToTrufitus),
        { type: 'item_on_npc', npcs: TRUFITUS, walkTo: true, handler: useOnTrufitus },
        click([VINE], 'search', searchForHerb, { scriptArriveDelay: true }),
        click(
            Object.keys(GROWTHS)
                .map(Number)
                .filter(id => id !== VINE),
            'search',
            searchForHerb,
        ),
        click([ROCKS], 'search', searchRocks),
        click([HAND_HOLDS], 'climb', climbHandHolds),
    ],
};
