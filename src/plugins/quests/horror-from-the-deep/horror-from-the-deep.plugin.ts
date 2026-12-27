import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { GUNNJORN, talkToGunnjorn } from './gunnjorn';
import { HORROR_JOURNAL } from './journal';
import { LARRISSA, talkToLarrissa, talkToLarrissaInside } from './larrissa';
import { QUEST_ID, horrorVarps } from './stages';

const CASKET = 'rs:rusty_casket';
/** Jagex's manual (1731, 2 November 2006): the same for each. */
const EXPERIENCE = 4662.5;
const REWARDED = ['magic', 'strength', 'ranged'] as const;

export default {
    pluginId: 'rs:horror_from_the_deep_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 78,
            name: 'Horror from the Deep',
            points: 2,
            journalHandler: HORROR_JOURNAL,
            varps: horrorVarps,
            onComplete: {
                /** Lost City 289's title and size. UNVERIFIED (HD-10): that they are of 2006, the lines of the rewards, and the jingle. */
                questCompleteWidget: {
                    title: 'You have survived the Horror From The Deep!',
                    rewardText: ['4662.5 Magic XP', '4662.5 Strength XP', '4662.5 Ranged XP'],
                    itemId: gameId(CASKET),
                    modelZoom: 225,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    for (const skill of REWARDED) {
                        player.skills.addExp(skill, EXPERIENCE);
                    }
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(LARRISSA.outside, QUEST_ID, talkToLarrissa),
        ...classicTalkHooks(LARRISSA.inside, QUEST_ID, talkToLarrissaInside),
        ...classicTalkHooks(GUNNJORN, QUEST_ID, talkToGunnjorn),
    ],
};
