import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setPickupRule } from '@plugins/items/item-rules';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { BALLISTA, firesBallista } from './ballista';
import { Elkoy, talkToElkoy } from './elkoy';
import { VILLAGE_JOURNAL } from './journal';
import { talkToBolren } from './king';
import { talkToMontai } from './montai';
import { AMULET, BOLKOY, BOLREN, KALRON, LOCAL_GNOME, MONTAI, QUEST_ID, REMSAI, TRACKERS, WARLORD, villageVarps } from './stages';
import { CHEST, DOOR, WALL, climbsWall, opensChest, opensDoor, searchesChest, shutsChest } from './stronghold';
import { THROUGH_BARS, talkToFirst, talkToSecond, talkToThird } from './trackers';
import { talkToBolkoy, talkToKalron, talkToLocalGnome, talkToRemsai } from './villagers';
import { mayTakeOrbs, talkToWarlord, warlordIsKilled } from './warlord';

setPickupRule('tree-gnome-village', mayTakeOrbs);

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

export default {
    pluginId: 'rs:tree_gnome_village_quest',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 122,
            name: 'Tree Gnome Village',
            points: 2,
            journalHandler: VILLAGE_JOURNAL,
            varps: villageVarps,
            onComplete: {
                /** As on salmoneus.net's picture, kept on 30 March 2007. UNVERIFIED (CQ-120): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Tree Gnome Village Quest!',
                    rewardText: ['11,450 Attack XP', 'Gnome Amulet of Protection'],
                    itemId: gameId(AMULET),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    giveOrDrop(player, { itemId: gameId(AMULET), amount: 1 });
                    player.skills.addExp('attack', 11_450);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(BOLREN, QUEST_ID, talkToBolren),
        ...classicTalkHooks(MONTAI, QUEST_ID, talkToMontai),
        ...classicTalkHooks(Elkoy.outside, QUEST_ID, talkToElkoy('in')),
        ...classicTalkHooks(Elkoy.inside, QUEST_ID, talkToElkoy('out')),
        ...classicTalkHooks(REMSAI, QUEST_ID, talkToRemsai),
        ...classicTalkHooks(LOCAL_GNOME, QUEST_ID, talkToLocalGnome),
        ...classicTalkHooks(KALRON, QUEST_ID, talkToKalron),
        ...classicTalkHooks(BOLKOY, QUEST_ID, talkToBolkoy),
        ...classicTalkHooks(TRACKERS.first, QUEST_ID, talkToFirst),
        ...classicTalkHooks(TRACKERS.second, QUEST_ID, talkToSecond, { approachRange: THROUGH_BARS }),
        ...classicTalkHooks(TRACKERS.third, QUEST_ID, talkToThird),
        ...classicTalkHooks(WARLORD, QUEST_ID, talkToWarlord),
        { type: 'npc_death', npcs: WARLORD, handler: warlordIsKilled },
        { ...clicked, objectIds: object(BALLISTA), options: 'fire', handler: firesBallista },
        { ...clicked, objectIds: object(DOOR), options: 'open', handler: opensDoor },
        { ...clicked, objectIds: object(WALL), options: 'climb-over', handler: climbsWall },
        { ...clicked, objectIds: object(CHEST.shut), options: 'open', scriptArriveDelay: true, handler: opensChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'search', handler: searchesChest },
        { ...clicked, objectIds: object(CHEST.open), options: 'close', scriptArriveDelay: true, handler: shutsChest },
    ],
};
