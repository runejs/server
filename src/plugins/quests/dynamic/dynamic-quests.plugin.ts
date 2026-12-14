import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import type { SkillName } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { renderJournal } from './journal';
import { runTrigger } from './play';
import { loadDynamicQuests } from './registry';
import type { Trigger } from './schema';
import { questState } from './state';
import type { DynamicQuest } from './store';

/**
 * Dynamic quests: every quest under `data/quests/dynamic` that loads and validates is registered as a quest, and
 * its cast members answer talk, use and kill through the quest's beats. See RuneJS/DYNAMIC-QUESTS-PLAN.md.
 */
const quests = loadDynamicQuests();

const castKeys = [...new Set(quests.flatMap(quest => quest.saga.cast.map(member => member.npc)))];

/** The game ids of every item some beat answers being used on a cast member. */
const usedItemIds = [
    ...new Set(
        quests.flatMap(quest =>
            quest.list.flatMap(beat => {
                const entry = beat.entry;
                if (!('on' in entry) || !('use' in entry.on)) {
                    return [];
                }
                const id = findItem(quest.itemKey(entry.on.use))?.gameId;
                return id === undefined ? [] : [id];
            }),
        ),
    ),
];

/**
 * The quests an NPC is cast in, those the player is in the middle of first, then those not started, then finished
 * ones, so a cast member shared by two quests answers for the one that matters now.
 */
const questsCasting = (player: Player, npcKey: string): { quest: DynamicQuest; role: string }[] =>
    quests
        .flatMap(quest => {
            const member = quest.castByNpc(npcKey);
            return member ? [{ quest, role: member.role }] : [];
        })
        .sort((a, b) => standing(player, a.quest) - standing(player, b.quest));

const standing = (player: Player, quest: DynamicQuest): number => {
    const state = questState(player, quest.id);
    if (state.ending) {
        return 2;
    }
    return state.act > 0 ? 0 : 1;
};

/** Plays the first quest that has a beat for this, or the first quest's idle answer when none has. */
const answer = async (player: Player, npcKey: string, build: (role: string) => Trigger, npc: Parameters<typeof runTrigger>[2]) => {
    const casting = questsCasting(player, npcKey);
    for (const { quest, role } of casting) {
        const trigger = build(role);
        const state = questState(player, quest.id);
        if (quest.triggerBeat(state.act, trigger, () => true) || casting.length === 1) {
            await runTrigger(quest, player, npc, trigger);
            return;
        }
    }

    if (casting.length > 0) {
        await runTrigger(casting[0].quest, player, npc, build(casting[0].role));
    }
};

const talk: npcInteractionActionHandler = ({ player, npc }) => {
    player.face(npc);
    void answer(player, npc.key, role => ({ talk: role }), npc);
};

const use: itemOnNpcActionHandler = ({ player, npc, item }) => {
    const itemKey = findItem(item.itemId)?.key;
    if (!itemKey) {
        return;
    }
    player.face(npc);
    void answer(player, npc.key, role => ({ use: itemKey, on: role }), npc);
};

const kill: npcDeathActionHandler = async ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    await answer(killer, npc.key, role => ({ kill: role }), null);
};

/** Each quest takes over an unimplemented quest's line in the quest tab. */
const nameQuestLines: playerInitActionHandler = ({ player }) => {
    for (const quest of quests) {
        player.modifyWidget(widgets.questTab, { childId: quest.saga.questTabId, text: quest.saga.title });
    }
};

const toQuest = (quest: DynamicQuest): Quest => {
    const saga = quest.saga;
    const journal = (player: Player) => renderJournal(quest, questState(player, quest.id));
    const journalHandler: QuestJournalHandler = { complete: journal };
    for (let act = 0; act <= saga.acts.length; act++) {
        journalHandler[act] = journal;
    }

    return new Quest({
        id: saga.id,
        questTabId: saga.questTabId,
        name: saga.title,
        points: saga.points,
        journalHandler,
        onComplete: {
            questCompleteWidget: {
                rewardText: saga.rewards.text,
                itemId: saga.rewards.scrollItem ? findItem(saga.rewards.scrollItem)?.gameId : undefined,
                modelZoom: 240,
            },
            giveRewards: (player?: Player) => {
                for (const [skill, amount] of Object.entries(saga.rewards.xp ?? {})) {
                    player?.skills.addExp(skill as SkillName, amount);
                }
            },
        },
    });
};

export default {
    pluginId: 'rs:dynamic_quests',
    quests: quests.map(toQuest),
    hooks: [
        { type: 'player_init', handler: nameQuestLines },
        ...(castKeys.length === 0
            ? []
            : [
                  { type: 'npc_interaction', npcs: castKeys, options: 'talk-to', walkTo: true, handler: talk },
                  { type: 'npc_death', npcs: castKeys, handler: kill },
                  ...(usedItemIds.length === 0
                      ? []
                      : [{ type: 'item_on_npc', npcs: castKeys, itemIds: usedItemIds, walkTo: true, handler: use }]),
              ]),
    ],
};
