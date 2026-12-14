import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem, findNpc } from '@engine/config/config-handler';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import type { SkillName } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { type AdminRequest, registerAdminOp } from '@server/admin/admin-server';
import { loadBosses } from '../../bosses/boss-registry';
import { type BossSummary, contextFor, frontierRole } from './context';
import { renderJournal } from './journal';
import { type FrontierSink, playerActor, runTrigger } from './play';
import { configCatalog, loadDynamicQuests } from './registry';
import { conditionHolds } from './rules';
import type { Trigger } from './schema';
import { type FrontierRecord, QuestService } from './service';
import { questState } from './state';
import { fightOf } from '../../bosses/boss-fight';
import { endFight, onBossWon } from './fights';
import { turnedCastMember } from './turned';
import { standDown } from '../../combat/core/turn-on';
import type { DynamicQuest } from './store';

/**
 * Dynamic quests: every quest under `data/quests/dynamic` that loads and validates is registered as a quest, and
 * its cast members answer talk, use and kill through the quest's beats. Frontiers go to the quest service, which
 * game-master seats drain through the `dq_*` admin ops. See RuneJS/DYNAMIC-QUESTS-PLAN.md.
 */

/** Where staged beats and the frontier queue are kept: `RUNEJS_DQ_STAGING`, else `.dq-staging` in the server folder. */
const stagingRoot = (): string => process.env.RUNEJS_DQ_STAGING || '.dq-staging';

/** How far from the player a cast member can be and still call out to them. */
const HAIL_DISTANCE = 15;

const findOnline = (username: string): Player | null => activeWorld?.findPlayer(username) ?? null;

/** A cast member near the player, so that it can call out when its beat is ready. */
const castMemberNear = (player: Player, npcKey: string): Npc | null =>
    activeWorld.npcList.find(npc => npc && npc.key === npcKey && npc.position.withinInteractionDistance(player.position, HAIL_DISTANCE)) ??
    null;

const service = new QuestService(loadDynamicQuests(), stagingRoot(), configCatalog, {
    conditionsFor: (username, quest) => {
        const player = findOnline(username);
        if (!player) {
            return null;
        }
        const state = questState(player, quest.id);
        const actor = playerActor(player, quest.id);
        return condition => conditionHolds(quest, state, actor, condition);
    },
    answered: record => hail(record),
});

/** Tells a waiting player that the cast member has thought of an answer. */
const hail = (record: FrontierRecord): void => {
    const player = findOnline(record.player);
    const quest = service.quests().find(candidate => candidate.id === record.quest);
    const role = quest ? frontierRole(quest, record.frontier) : null;
    const member = quest && role ? quest.cast(role) : undefined;
    if (!player || !member) {
        return;
    }
    const name = member.name ?? castName(member.npc);
    castMemberNear(player, member.npc)?.say('Ah, there you are. I have thought about what you said.');
    player.sendMessage(`${name} would like another word with you.`);
};

/** A cast member's own name, for one the saga does not rename. */
const castName = (npcKey: string): string => {
    try {
        return findNpc(npcKey).name ?? 'Someone';
    } catch {
        return 'Someone';
    }
};

const frontierSink: FrontierSink = {
    reached: (frontier, player, state) => {
        service.reached(player.username, frontier, state, 'waiting');
    },
    prefetch: (frontier, player, state) => {
        service.reached(player.username, frontier, state, 'prefetch');
    },
};

const canon = service.quests();

const castKeys = [...new Set(canon.flatMap(quest => quest.saga.cast.map(member => member.npc)))];

/** The game ids of every item some beat answers being used on a cast member. */
const usedItemIds = [
    ...new Set(
        canon.flatMap(quest =>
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
 * The quests an NPC is cast in, as this player plays them: those the player is in the middle of first, then those
 * not started, then finished ones, so a cast member shared by two quests answers for the one that matters now.
 */
const questsCasting = (player: Player, npcKey: string): { quest: DynamicQuest; role: string }[] =>
    canon
        .flatMap(quest => {
            const member = quest.castByNpc(npcKey);
            return member ? [{ quest: service.questFor(player.username, quest.id), role: member.role }] : [];
        })
        .sort((a, b) => standing(player, a.quest) - standing(player, b.quest));

const standing = (player: Player, quest: DynamicQuest): number => {
    const state = questState(player, quest.id);
    if (state.ending) {
        return 2;
    }
    return state.act > 0 ? 0 : 1;
};

/** Plays the first quest that has a beat for this, or the first quest's answer (idle line or frontier) when none has. */
const answer = async (player: Player, npcKey: string, build: (role: string) => Trigger, npc: Npc | null) => {
    const casting = questsCasting(player, npcKey);
    for (const { quest, role } of casting) {
        const trigger = build(role);
        const state = questState(player, quest.id);
        if (quest.triggerBeat(state.act, trigger, () => true)) {
            await runTrigger(quest, player, npc, trigger, frontierSink);
            return;
        }
    }

    if (casting.length > 0) {
        await runTrigger(casting[0].quest, player, npc, build(casting[0].role), frontierSink);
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

/**
 * A cast member beaten in a fight yields instead of dying: always when a quest turned it on the player (the story
 * must not lose it), and otherwise only when a defeat beat answers for this player, so that a cast member who is a
 * fighter by nature can still be killed and answer a kill beat.
 */
const defeat: npcDefeatActionHandler = async ({ npc, killer, spare }) => {
    // A boss fight decides what becomes of its boss.
    if (!killer || !isPlayer(killer) || fightOf(npc)) {
        return;
    }
    const turned = turnedCastMember(npc);
    const castKey = turned?.castKey ?? npc.key;
    const casting = questsCasting(killer, castKey);
    if (casting.length === 0) {
        return;
    }
    const answered = casting.some(({ quest, role }) => quest.triggerBeat(questState(killer, quest.id).act, { defeat: role }, () => true));
    if (!turned && !answered) {
        return;
    }

    spare();
    const speaker = turned ? await endFight(npc, killer, turned) : (standDown(npc, killer), npc);
    await answer(killer, castKey, role => ({ defeat: role }), speaker);
};

// A boss fight a cast member sent the player into, won: that cast member's defeat beat plays.
onBossWon(async (player, party, speaker) => {
    await answer(player, party.castKey, role => ({ defeat: role }), speaker);
});

const kill: npcDeathActionHandler = async ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    await answer(killer, npc.key, role => ({ kill: role }), null);
};

const toQuest = (quest: DynamicQuest): Quest => {
    const saga = quest.saga;
    const journal = (player: Player) => renderJournal(service.questFor(player.username, quest.id), questState(player, quest.id));
    const journalHandler: QuestJournalHandler = { complete: journal };
    for (let act = 0; act <= saga.acts.length; act++) {
        journalHandler[act] = journal;
    }

    return new Quest({
        id: saga.id,
        questTabId: saga.questTabId,
        // The line is an unimplemented quest's; the player re-sends this text on login and after tab swaps.
        questTabText: saga.title,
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

const text = (request: AdminRequest, field: string): string => {
    const value = request[field];
    if (typeof value !== 'string' || value.length === 0) {
        throw new Error(`${field} is required`);
    }
    return value;
};

const optionalText = (request: AdminRequest, field: string): string | undefined =>
    typeof request[field] === 'string' ? (request[field] as string) : undefined;

const requireFrontier = (request: AdminRequest): FrontierRecord => {
    const record = service.frontier(text(request, 'frontier'));
    if (!record) {
        throw new Error(`no frontier ${request.frontier}`);
    }
    return record;
};

let bossSummaries: BossSummary[] | null = null;

/** The bosses a game master may name, read once from data/config/bosses. */
const bosses = (): BossSummary[] =>
    (bossSummaries ??= [...loadBosses().entries()].map(([id, boss]) => ({ id, name: boss.name ?? id, npc: boss.npc })));

const withContext = (record: FrontierRecord) => ({
    record,
    context: contextFor(service.questFor(record.player, record.quest), record, bosses()),
});

/** The game-master and keeper surface, served on the admin channel and wrapped as MCP tools by `runejs-quests`. */
registerAdminOp('dq_frontiers', request =>
    service.list({ player: optionalText(request, 'player'), status: optionalText(request, 'status') as FrontierRecord['status'] }),
);
registerAdminOp('dq_next', request => {
    const record = service.next(optionalText(request, 'player'));
    return record ? withContext(record) : null;
});
registerAdminOp('dq_context', request => withContext(requireFrontier(request)));
registerAdminOp('dq_stage', request => service.stage(requireFrontier(request).id, request.beat));
registerAdminOp('dq_defer', request => service.defer(requireFrontier(request).id, text(request, 'reason')));
registerAdminOp('dq_staged', () => service.staged());
registerAdminOp('dq_merge', request => ({ errors: service.merge(text(request, 'quest'), text(request, 'player'), text(request, 'beat')) }));
registerAdminOp('dq_reject', request => {
    service.reject(text(request, 'quest'), text(request, 'player'), text(request, 'beat'), text(request, 'reason'));
    return { rejected: request.beat };
});

export default {
    pluginId: 'rs:dynamic_quests',
    quests: canon.map(toQuest),
    hooks: [
        ...(castKeys.length === 0
            ? []
            : [
                  { type: 'npc_interaction', npcs: castKeys, options: 'talk-to', walkTo: true, handler: talk },
                  { type: 'npc_death', npcs: castKeys, handler: kill },
                  // No key filter: a cast member a quest turned has another NPC's key while it fights.
                  { type: 'npc_defeat', handler: defeat },
                  ...(usedItemIds.length === 0
                      ? []
                      : [{ type: 'item_on_npc', npcs: castKeys, itemIds: usedItemIds, walkTo: true, handler: use }]),
              ]),
    ],
};
