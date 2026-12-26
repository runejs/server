import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { cookingSourceIds } from '@plugins/skills/cooking/cooking';
import { furnacesToUse } from '@plugins/skills/smithing/furnaces';
import { talkToTamayuAtHome, talkToTiadecheAtHome, talkToTinsayAtHome, tradeWithTiadeche } from './at-home';
import { VOLATILE, burnInFurnace, explode, lightBones } from './bones';
import './fishing';
import './karambwan';
import { TRIO_JOURNAL } from './journal';
import { talkToLubufu, useOnLubufu } from './lubufu';
import { makingHooks } from './making';
import { MONKEY, strikeAtMonkey } from './monkeys';
import { Bones, QUEST_ID, RAW_KARAMBWAN, SANDWICH, trioVarps } from './stages';
import { talkToTamayu, useOnTamayu } from './tamayu';
import { talkToTiadeche, useOnTiadeche } from './tiadeche';
import { sendsToSons, talkToTimfraku } from './timfraku';
import { talkToTinsay, useOnTinsay } from './tinsay';
import { mayPray, openBambooDoor } from './village';

const TIMFRAKU = 'rs:timfraku';
const LUBUFU = 'rs:lubufu';
/** Each son by the key he has in the jungle and the one at home: our cache shows him at the one or the other by the quest's varp. */
const TIADECHE = { away: 'rs:tiadeche', home: 'rs:tiadeche:1164' };
const TINSAY = { away: 'rs:tinsay', home: 'rs:tinsay:1166' };
/** The same man in both places, told apart by where his spawn is. */
const TAMAYU = 'rs:tamayu';

const refusesToEat: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('You really, really do not want to eat that.');
};

export default {
    pluginId: 'rs:tai_bwo_wannai_trio',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 116,
            name: 'Tai Bwo Wannai Trio',
            points: 2,
            journalHandler: TRIO_JOURNAL,
            varps: trioVarps,
            onComplete: {
                questCompleteWidget: {
                    // salmoneus.net's screenshot, kept 11 October 2007: no commas in the sums
                    title: "You have completed the 'Tai Bwo Wannai Trio' Quest!",
                    rewardText: ['2500 Attack & Strength XP', '5000 Fishing XP', '5000 Cooking XP'],
                    itemId: gameId(RAW_KARAMBWAN),
                    modelZoom: 260,
                    // OSRS 75, t5054
                    jingle: 'rs:quest_complete_2',
                },
                // The experience is his sons' to give, each at home
                giveRewards: (player: Player): void => {
                    void player.showWhenFree(() => void sendsToSons(player), { wait: 0 });
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(TIMFRAKU, QUEST_ID, talkToTimfraku),
        ...classicTalkHooks(LUBUFU, QUEST_ID, talkToLubufu),
        ...classicTalkHooks(TIADECHE.away, QUEST_ID, talkToTiadeche),
        ...classicTalkHooks(TINSAY.away, QUEST_ID, talkToTinsay),
        ...classicTalkHooks(TIADECHE.home, QUEST_ID, talkToTiadecheAtHome),
        ...classicTalkHooks(TINSAY.home, QUEST_ID, talkToTinsayAtHome),
        ...classicTalkHooks(TAMAYU, QUEST_ID, action =>
            action.npc.key === 'rs:unnamed_2488' ? talkToTamayuAtHome(action) : talkToTamayu(action),
        ),
        { type: 'npc_interaction', npcs: TIADECHE.home, options: 'trade', walkTo: true, handler: tradeWithTiadeche },
        { type: 'item_on_npc', npcs: LUBUFU, walkTo: true, handler: useOnLubufu },
        { type: 'item_on_npc', npcs: TIADECHE.away, walkTo: true, handler: useOnTiadeche },
        { type: 'item_on_npc', npcs: TINSAY.away, walkTo: true, handler: useOnTinsay },
        { type: 'item_on_npc', npcs: TAMAYU, walkTo: true, handler: useOnTamayu },
        { type: 'npc_interaction', npcs: MONKEY, options: 'attack', priority: 10, mayPass: true, handler: strikeAtMonkey },
        ...makingHooks,
        { type: 'item_on_item', items: [{ item1: 'rs:tinderbox', item2: Bones.raw }], handler: lightBones },
        {
            type: 'item_on_object',
            objectIds: furnacesToUse.map(id => `rs:object/${id}` as const),
            itemIds: [Bones.raw, Bones.burnt],
            walkTo: true,
            handler: burnInFurnace,
        },
        {
            type: 'item_on_object',
            objectIds: cookingSourceIds().map(id => `rs:object/${id}` as const),
            itemIds: [...VOLATILE],
            walkTo: true,
            scriptArriveDelay: true,
            handler: explode,
        },
        { type: 'item_interaction', itemIds: SANDWICH, options: 'eat', handler: refusesToEat },
        { type: 'object_interaction', objectIds: 'rs:object/779', options: 'open', walkTo: true, handler: openBambooDoor },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/3863',
            options: ['pray-at', 'pray'],
            first: true,
            walkTo: true,
            handler: mayPray,
        },
    ],
};
