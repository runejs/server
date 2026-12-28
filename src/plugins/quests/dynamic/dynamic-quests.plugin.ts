import { join } from 'path';
import { ActionPipeline } from '@engine/action/action-pipeline';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { TileCoords, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, findNpc, findObject, useDynamicItems } from '@engine/config/config-handler';
import type { QuestJournalHandler } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import type { SkillName } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { type AdminRequest, registerAdminOp } from '@server/admin/admin-server';
import { fightOf } from '../../bosses/boss-fight';
import { loadBosses, reloadBosses } from '../../bosses/boss-registry';
import { standDown } from '../../combat/core/turn-on';
import { type BossSummary, type NearbyObject, contextFor, frontierRole } from './context';
import { endFight, goHome, onBossWon } from './fights';
import { renderJournal } from './journal';
import { observationOf } from './listen';
import { type Observation, ObservationLog, areaAt, chunkTarget } from './observe';
import { type FrontierSink, beatFor, onQuestProgress, playerActor, runTrigger } from './play';
import { configCatalog, loadDynamicQuests, readDynamicQuests } from './registry';
import { owedSwaps } from './replaced-items';
import { conditionHolds } from './rules';
import { type Beat, type Home, type Trigger, isOwnItem } from './schema';
import { type FrontierRecord, QuestService, parseDeferUntil, questFolder } from './service';
import { currentAct, questState } from './state';
import { type DynamicQuest, dynamicQuestRoot } from './store';
import { turnedCastMember } from './turned';

/**
 * Dynamic quests: every quest under `data/quests/dynamic` that loads and validates is registered as a quest, and
 * its cast members answer talk, use and kill through the quest's beats. Frontiers go to the quest service, which
 * game-master seats drain through the `dq_*` admin ops. See docs/DYNAMIC-QUESTS.md.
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

/**
 * The quests' own items. Their permanent ids are in `ids.json` beside the quest folders: the canon volume on the host,
 * committed here with the quests that declare them.
 */
const questItems = useDynamicItems(join(dynamicQuestRoot(), 'ids.json'));

const service = new QuestService(loadDynamicQuests(), stagingRoot(), configCatalog, {
    conditionsFor: (username, quest) => {
        const player = findOnline(username);
        if (!player) {
            return null;
        }
        const state = questState(player, quest.id);
        const actor = playerActor(player, quest);
        return condition => conditionHolds(quest, state, actor, condition);
    },
    answered: record => hail(record),
    // Read at the time of a change, long after this module has loaded.
    playChanged: () => refreshHooks(),
});

// A player moving on in a quest wakes the frontiers given back until then; completing it counts as every act reached.
onQuestProgress((player, questId, progress) => {
    const acts = service.quests().find(quest => quest.id === questId)?.saga.acts.length ?? 0;
    service.progressed(player.username, questId, progress === 'complete' ? acts + 1 : progress);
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

/**
 * What the hooks listen for. The hooks hold these arrays and read them on every action, so refilling them in place
 * (`refreshHooks`, whenever the service says what can play changed: a stage, reject, merge, supersede, plant, reload) changes what the server answers without a restart:
 * a cast member a new saga brings, an item a new beat names, an object a game master planted.
 */
const castKeys: string[] = [];
/** The game ids of every item some beat answers being used on a cast member. */
const usedItemIds: number[] = [];
/** Planted objects: their ids, their options (lower case, as the hooks compare them) and their tiles. */
const plantedObjectIds: number[] = [];
const plantedOptions: string[] = [];
const plantedTiles: TileCoords[] = [];

const refill = <T>(target: T[], values: Iterable<T>): void => {
    target.splice(0, target.length, ...values);
};

/**
 * The quests an NPC is cast in, as this player plays them: those the player is in the middle of first, then those
 * not started, then finished ones, so a cast member shared by two quests answers for the one that matters now.
 */
const questsCasting = (player: Player, npcKey: string): { quest: DynamicQuest; role: string }[] =>
    service
        .quests()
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

/**
 * Plays the first quest that has a beat for this as the player stands now (its act and conditions). When none has,
 * one quest answers with its idle line or a frontier: the one whose own item was used, else the first.
 */
const answer = async (player: Player, npcKey: string, build: (role: string) => Trigger, npc: Npc | null) => {
    const casting = questsCasting(player, npcKey);
    for (const { quest, role } of casting) {
        const trigger = build(role);
        if (beatFor(quest, player, npc, trigger)) {
            await runTrigger(quest, player, npc, trigger, frontierSink);
            return;
        }
    }

    // Nothing answers: the frontier is the quest's whose own item this is, else the one that matters most now
    const owner = casting.find(({ quest, role }) => {
        const trigger = build(role);
        return 'use' in trigger && trigger.use.startsWith(`${quest.id}/`);
    });
    const asked = owner ?? casting[0];
    if (asked) {
        await runTrigger(asked.quest, player, npc, build(asked.role), frontierSink);
    }
};

/** Whether any quest casting this NPC has a beat for this player's talk now. */
const hasTalkBeat = (player: Player, npc: Npc): boolean =>
    questsCasting(player, npc.key).some(({ quest, role }) => beatFor(quest, player, npc, { talk: role }) !== null);

/** Whether the player is in the middle of a quest casting this NPC (started, not yet ended). */
const underWayWith = (player: Player, npc: Npc): boolean =>
    questsCasting(player, npc.key).some(({ quest }) => standing(player, quest) === 0);

/**
 * Talking to a cast member. When a classic quest's hook stands behind this one (`fallback`), no beat fits and the
 * player is not in the middle of a quest casting this NPC, it passes, so the NPC's own lines answer and no frontier is
 * raised for a conversation the player already had. While such a quest is under way it always answers, so a beat not
 * written yet still raises its frontier.
 */
const talk: npcInteractionActionHandler = ({ player, npc, fallback }) => {
    if (fallback && !hasTalkBeat(player, npc) && !underWayWith(player, npc)) {
        return PASS;
    }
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
    const answered = casting.some(({ quest, role }) => beatFor(quest, killer, npc, { defeat: role }));
    if (!turned && !answered) {
        return;
    }

    spare();
    let speaker: Npc | null = npc;
    if (turned) {
        speaker = await endFight(npc, killer, turned);
    } else {
        standDown(npc, killer);
    }
    try {
        await answer(killer, castKey, role => ({ defeat: role }), speaker);
    } finally {
        // In the shared world it may have been led away; an arena's copy is gone by now
        goHome(npc);
    }
};

// A boss fight a cast member sent the player into, won: that cast member's defeat beat plays.
onBossWon(async (player, party, speaker) => {
    await answer(player, party.castKey, role => ({ defeat: role }), speaker);
});

/** A planted object: the first quest with a beat for it plays; none, and it is just an object. */
const search: objectInteractionActionHandler = async ({ player, object, position, option }) => {
    const trigger: Trigger = { object: object.objectId, at: { x: position.x, y: position.y, level: position.level }, option };
    const quests = service.quests().map(quest => service.questFor(player.username, quest.id));
    const planted = quests.find(quest => beatFor(quest, player, null, trigger));
    await runTrigger(planted ?? quests[0], player, null, trigger, frontierSink);
};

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
    if (service.isParked(record)) {
        throw new Error(`quest ${record.quest} is not loaded (dropped at a reload); its frontier waits for it to load again`);
    }
    return record;
};

let bossSummaries: BossSummary[] | null = null;

/** The bosses a game master may name, read once from data/config/bosses. */
const bosses = (): BossSummary[] =>
    (bossSummaries ??= [...loadBosses().entries()].map(([id, boss]) => ({ id, name: boss.name ?? id, npc: boss.npc })));

/** How far from a cast member an object can be and still be offered for planting. */
const NEARBY_DISTANCE = 6;

/** The objects with options near the cast member a frontier belongs to, as it stands now. */
const nearbyObjects = (record: FrontierRecord): NearbyObject[] => {
    const quest = service.quests().find(candidate => candidate.id === record.quest);
    const role = quest ? frontierRole(quest, record.frontier) : null;
    const member = quest && role ? quest.cast(role) : undefined;
    const player = findOnline(record.player);
    const npc = member && player ? castMemberNear(player, member.npc) : null;
    return npc ? objectsAround(npc.position).filter(object => object.options.length > 0) : [];
};

/** The named objects within a few tiles of a spot on its floor, with their options (none for scenery). */
const objectsAround = (centre: Position): NearbyObject[] => {
    const chunk = activeWorld.chunkManager.getChunkForWorldPosition(centre);
    const found: NearbyObject[] = [];
    for (const area of activeWorld.chunkManager.getSurroundingChunks(chunk, 1)) {
        for (const object of area.filestoreLandscapeObjects.values()) {
            if (object.level !== centre.level || Math.max(Math.abs(object.x - centre.x), Math.abs(object.y - centre.y)) > NEARBY_DISTANCE) {
                continue;
            }
            const config = findObject(object.objectId);
            const options = (config?.options ?? []).filter((option): option is string => !!option && option !== 'null');
            if (config?.name && config.name !== 'null') {
                found.push({ object: object.objectId, name: config.name, at: { x: object.x, y: object.y, level: object.level }, options });
            }
        }
    }
    return found;
};

/**
 * Homes: a cast member whose quest gives them a home is moved there in the shared world, and moved back where the
 * game spawned them when the home is taken away. Copies in arenas and personal instances are left alone.
 */
/** The cast member's NPC in the shared world: the one the game spawned inside one of the quest's areas. */
const castInWorld = (quest: DynamicQuest, npcKey: string): Npc[] => {
    const { areas } = service.world(quest.id);
    return activeWorld.npcList.filter(npc => {
        if (!npc || npc.key !== npcKey || npc.instance !== activeWorld.globalInstance || turnedCastMember(npc)) {
            return false;
        }
        const { x, y, level } = npc.original.position;
        return !!areaAt({ areas }, { x, y, level })?.inside;
    });
};

/** Moves one cast member to its home, or back to where the game spawned it when it has none. */
const settle = (npc: Npc, home: Home | undefined): void => {
    // A cast member is the quest's: it stays where the quest puts it, and walks home by no rule of its own
    npc.markScripted();
    const { position, movementRadius } = npc.original;
    const target = home ? new Position(home.at.x, home.at.y, home.at.level) : position;
    const radius = home ? (home.radius ?? movementRadius) : movementRadius;
    if (!npc.initialPosition.equals(target) || npc.movementRadius !== radius) {
        npc.rehome(target, radius);
    }
};

const homeOf = (quest: DynamicQuest, role: string): Home | undefined =>
    (service.world(quest.id).homes ?? []).find(candidate => candidate.role === role);

/** Settles every cast member already in the world, after a canon change. */
const applyHomes = (): void => {
    if (!activeWorld) {
        return;
    }
    for (const quest of service.quests()) {
        for (const member of quest.saga.cast) {
            const home = homeOf(quest, member.role);
            for (const npc of castInWorld(quest, member.npc)) {
                settle(npc, home);
            }
        }
    }
};

/**
 * Settles a cast member as it enters the world: at startup, before anyone has logged in, and on a respawn (rehoming
 * rewrites the NPC's spawn, so a respawn usually lands home already).
 */
const enteredWorld = ({ npc }: { npc: Npc }): void => {
    for (const quest of service.quests()) {
        for (const member of quest.saga.cast) {
            if (member.npc === npc.key && castInWorld(quest, member.npc).includes(npc)) {
                settle(npc, homeOf(quest, member.role));
            }
        }
    }
};

/** For the keeper: every cast member as they stand in the shared world, their home, and what is around them. */
const castView = (questId: string) => {
    const quest = service.quests().find(candidate => candidate.id === questId);
    if (!quest) {
        throw new Error(`no quest ${questId}`);
    }
    const homes = service.world(quest.id).homes ?? [];
    return quest.saga.cast.map(member => {
        const npc = activeWorld ? castInWorld(quest, member.npc)[0] : undefined;
        const at = npc?.position;
        return {
            role: member.role,
            npc: member.npc,
            name: member.name ?? castName(member.npc),
            voice: member.voice,
            home: homes.find(home => home.role === member.role) ?? null,
            standing: at ? { x: at.x, y: at.y, level: at.level } : null,
            around: at ? [...new Set(objectsAround(at).map(object => object.name))].sort() : [],
        };
    });
};

const withContext = (record: FrontierRecord) => ({
    record,
    context: contextFor(service.questFor(record.player, record.quest), record, bosses(), nearbyObjects(record)),
});

/**
 * Listening: what players do in a quest's areas goes to the observation log, for the keeper to read. Nothing here
 * answers the player or changes what the action does; the observer only looks.
 */
const observations = new ObservationLog(questId => join(stagingRoot(), questFolder(questId), 'observations.json'));

/** One id per login, so the log can tell five clicks in one sitting from five players. */
const sessions = new WeakMap<Player, string>();
const sessionOf = (player: Player): string => {
    let session = sessions.get(player);
    if (!session) {
        session = `${player.username}-${Date.now().toString(36)}`;
        sessions.set(player, session);
    }
    return session;
};

const observeFor = (player: Player, observation: Observation): void => {
    for (const quest of service.quests()) {
        observations.record(
            quest.id,
            service.world(quest.id),
            player.username,
            sessionOf(player),
            currentAct(player, quest.id),
            observation,
        );
    }
};

ActionPipeline.observe((action, args) => {
    const seen = observationOf(action, args, npcKey => castKeys.includes(npcKey));
    if (seen) {
        observeFor(seen.player, seen.observation);
    }
});

/** How often where players stand is sampled: every 10 ticks, six seconds. */
const VISIT_SAMPLE_TICKS = 10;
let sampling = false;

/** Samples where players stand, once the world is running; the first login starts it. */
const startSampling = (): void => {
    if (sampling || !activeWorld) {
        return;
    }
    sampling = true;
    let ticks = 0;
    activeWorld.tickComplete.subscribe(() => {
        if (++ticks % VISIT_SAMPLE_TICKS !== 0) {
            return;
        }
        for (const player of activeWorld.playerList) {
            if (!player) {
                continue;
            }
            const at = { x: player.position.x, y: player.position.y, level: player.position.level };
            observeFor(player, { kind: 'visit', target: chunkTarget(at), name: `chunk ${at.x >> 3},${at.y >> 3}`, at });
        }
    });
};

const CONSIDERED_SWAPS = 'questItemSwaps';

/**
 * Hands a player the quest's own item in place of the ordinary one an earlier version of the quest gave them, where
 * the saga says it replaced one (`replaces`); see `owedSwaps`. Only in the pack, one item per own item.
 */
const swapReplacedItems = (player: Player): void => {
    for (const quest of service.quests()) {
        const state = questState(player, quest.id);
        const actor = playerActor(player, quest);
        const { swaps, considered } = owedSwaps(quest, {
            state,
            complete: player.quests.some(entry => entry.questId === quest.id && entry.complete),
            holds: key => actor.itemAmount(key),
            holdsCondition: condition => conditionHolds(quest, state, actor, condition),
            considered: (player.savedMetadata[CONSIDERED_SWAPS] as string[] | undefined) ?? [],
        });
        player.savedMetadata[CONSIDERED_SWAPS] = considered;
        for (const { own, ordinary } of swaps) {
            const slot = player.inventory.findIndex(findItem(ordinary)!.gameId);
            const ownId = findItem(own)?.gameId;
            if (slot !== -1 && ownId !== undefined) {
                player.inventory.set(slot, { itemId: ownId, amount: 1 });
                logger.info(`[dynamic quests] ${player.username}: ${ordinary} in slot ${slot} became ${own}, which the quest now gives.`);
            }
        }
    }
};

const loggedIn = ({ player }: { player: Player }): void => {
    sessionOf(player);
    swapReplacedItems(player);
    startSampling();
};

/** The game-master and keeper surface, served on the admin channel and wrapped as MCP tools by `runejs-quests`. */
registerAdminOp('dq_frontiers', request =>
    service.list({
        player: optionalText(request, 'player'),
        status: optionalText(request, 'status') as FrontierRecord['status'],
        // Those of quests not loaded now, out of every queue until they are
        parked: request.parked === true,
    }),
);
registerAdminOp('dq_next', request => {
    const record = service.next(optionalText(request, 'player'));
    return record ? withContext(record) : null;
});
registerAdminOp('dq_context', request => withContext(requireFrontier(request)));
registerAdminOp('dq_stage', request => service.stage(requireFrontier(request).id, request.beat));
registerAdminOp('dq_defer', request => service.defer(requireFrontier(request).id, text(request, 'reason'), parseDeferUntil(request.until)));
registerAdminOp('dq_staged', () => service.staged());
registerAdminOp('dq_merge', request => ({ errors: service.merge(text(request, 'quest'), text(request, 'player'), text(request, 'beat')) }));
registerAdminOp('dq_reject', request => {
    service.reject(text(request, 'quest'), text(request, 'player'), text(request, 'beat'), text(request, 'reason'));
    return { rejected: request.beat };
});
/**
 * Cutscenes, as beats are run: a game master stages one for their player (it plays for them when a beat staged for
 * them names it), the keeper merges it into canon or rejects it. `list` shows canon's and what is staged.
 */
registerAdminOp('dq_cutscene', request => {
    const action = text(request, 'action');
    const quest = text(request, 'quest');
    switch (action) {
        case 'stage':
            return service.stageCutscene(quest, text(request, 'player'), request.cutscene);
        case 'merge':
            return { errors: service.mergeCutscene(quest, text(request, 'player'), text(request, 'id')) };
        case 'reject':
            service.rejectCutscene(quest, text(request, 'player'), text(request, 'id'), text(request, 'reason'));
            return { rejected: request.id };
        case 'list':
            return {
                canon: service.quests().find(candidate => candidate.id === quest)?.cutscenes ?? [],
                staged: service.stagedCutsceneList().filter(file => file.quest === quest),
            };
        default:
            throw new Error('action is "stage", "merge", "reject" or "list"');
    }
});
/** The keeper adds or changes one of a quest's own items in its saga. */
registerAdminOp('dq_item', request => ({ errors: service.setItem(text(request, 'quest'), request.item) }));
registerAdminOp('dq_plant', request => service.plant(text(request, 'quest'), text(request, 'player'), request.beat));
registerAdminOp('dq_supersede', request => ({ errors: service.supersede(text(request, 'quest'), request.beat) }));
/** For the director: how many observations of each quest wait on the keeper. */
registerAdminOp('dq_signals', () =>
    service
        .quests()
        .map(quest => ({ quest: quest.id, signals: observations.signals(quest.id, service.world(quest.id)).length }))
        .filter(summary => summary.signals > 0),
);
/** For the keeper: the quest's areas, what waits on it, and the busiest of everything else recorded. */
registerAdminOp('dq_observations', request => {
    const quest = text(request, 'quest');
    const world = service.world(quest);
    const limit = typeof request.limit === 'number' ? request.limit : 40;
    return {
        world,
        signals: observations.signals(quest, world).map(signal => signal.entry),
        recorded: observations.entries(quest).slice(0, limit),
    };
});
registerAdminOp('dq_settle', request => {
    const verdict = text(request, 'verdict');
    if (verdict !== 'ignored' && verdict !== 'acted' && verdict !== 'uninteresting') {
        throw new Error('verdict is "ignored", "acted" or "uninteresting"');
    }
    return observations.settle(text(request, 'quest'), text(request, 'key'), verdict, text(request, 'note'));
});
registerAdminOp('dq_area', request => ({ errors: service.setArea(text(request, 'quest'), request.area) }));
/** For the keeper: the quest's places, areas and homes, and where each cast member stands and what is around them. */
registerAdminOp('dq_world', request => {
    const quest = text(request, 'quest');
    const saga = service.quests().find(candidate => candidate.id === quest)?.saga;
    return { places: saga?.places ?? [], world: service.world(quest), cast: castView(quest) };
});
registerAdminOp('dq_home', request => ({
    errors: service.setHome(text(request, 'quest'), text(request, 'role'), request.home === undefined ? null : request.home),
}));
/** Reads the quest folders and the boss files again: hand edits, or commits pulled from elsewhere, with no restart. */
registerAdminOp('dq_reload', () => {
    // A canon pull or push may have rewritten the ledger: what it holds now is merged in, never forgotten.
    questItems.ledger.reload();
    reloadBosses();
    bossSummaries = null;
    const read = readDynamicQuests();
    // What did not load says why: a quest dropped from canon is one of these, or its folder is gone
    return { ...service.reload(read.quests), unloaded: read.unloaded };
});

/**
 * Makes the server's items match the quests: every own item in canon (the saga's and merged beats') with its
 * permanent id, every one a staged beat brings in with a provisional id until it is merged, and none that no saga or
 * staged beat declares any more (a rejected draft's).
 */
const syncQuestItems = (quests: DynamicQuest[], staged: { quest: DynamicQuest; beat: Beat; player: string }[]): void => {
    const wanted = new Map<
        string,
        { quest: DynamicQuest; declaration: ReturnType<DynamicQuest['itemDeclaration']>; canon: boolean; players: Set<string> }
    >();
    for (const quest of quests) {
        for (const item of quest.items().filter(isOwnItem)) {
            wanted.set(quest.ownItemKey(item.id), { quest, declaration: quest.itemDeclaration(item), canon: true, players: new Set() });
        }
    }
    // A staged item is for the players whose staged beats bring it in (staging refuses one declared differently)
    for (const { quest, beat, player } of staged) {
        for (const item of beat.items ?? []) {
            const key = quest.ownItemKey(item.id);
            const known = wanted.get(key);
            if (!known) {
                wanted.set(key, { quest, declaration: quest.itemDeclaration(item), canon: false, players: new Set([player]) });
            } else if (!known.canon) {
                known.players.add(player);
            }
        }
    }
    // A quest item may be a copy of another of the quest's items, declared in any order: declare what can be until
    // nothing more can.
    let pending = [...wanted.values()];
    while (pending.length > 0) {
        const left = pending.filter(
            ({ declaration, canon, players }) => questItems.declare(declaration, canon, players).problems.length > 0,
        );
        if (left.length === pending.length) {
            for (const { quest, declaration, canon, players } of left) {
                const problems = questItems.declare(declaration, canon, players).problems;
                logger.warn(`[dynamic quests] ${quest.id}: ${declaration.key} does not exist: ${problems.join('; ')}`);
            }
            break;
        }
        pending = left;
    }
    for (const key of questItems.keys()) {
        if (!wanted.has(key)) {
            questItems.withdraw(key);
        }
    }
};

/** The quests this plugin has put in the quest map, so it can take back those no longer loaded. */
const inQuestMap = new Set<string>();

/** Refills what the hooks listen for from canon and staged beats, and puts canon's quests in the quest map. */
const refreshHooks = (): void => {
    applyHomes();
    const quests = service.quests();
    const byId = new Map(quests.map(quest => [quest.id, quest]));
    const beats = [
        ...quests.flatMap(quest => quest.list.map(beat => ({ quest, beat }))),
        ...service.staged().flatMap(file => {
            const quest = byId.get(file.quest);
            return quest ? [{ quest, beat: file.beat }] : [];
        }),
    ];

    refill(castKeys, new Set(quests.flatMap(quest => quest.saga.cast.map(member => member.npc))));
    syncQuestItems(
        quests,
        service
            .staged()
            .flatMap(file => (byId.get(file.quest) ? [{ quest: byId.get(file.quest)!, beat: file.beat, player: file.player }] : [])),
    );

    const items = new Set<number>();
    const objects = new Set<number>();
    const options = new Set<string>();
    const tiles = new Map<string, TileCoords>();
    for (const { quest, beat } of beats) {
        const entry = beat.entry;
        if (!('on' in entry)) {
            continue;
        }
        if ('use' in entry.on) {
            const id = findItem(quest.itemKey(entry.on.use))?.gameId;
            if (id !== undefined) {
                items.add(id);
            }
        } else if ('object' in entry.on) {
            const at = { x: entry.on.at.x, y: entry.on.at.y, level: entry.on.at.level ?? 0 };
            objects.add(entry.on.object);
            options.add(entry.on.option.toLowerCase());
            tiles.set(`${at.x},${at.y},${at.level}`, at);
        }
    }
    // A quest's own items, canon or staged, are heard when used on a cast member whether or not a beat answers them
    // yet: using one reaches a frontier, so a game master can write what it does.
    for (const key of questItems.keys()) {
        const id = findItem(key)?.gameId;
        if (id !== undefined) {
            items.add(id);
        }
    }
    refill(usedItemIds, items);
    refill(plantedObjectIds, objects);
    refill(plantedOptions, options);
    refill(plantedTiles, tiles.values());

    // The quest tab and quest points follow canon: a quest a reload changed is its new self there, one it dropped is
    // gone from both, as after a restart, and comes back when it loads again.
    const loaded = new Set(quests.map(quest => quest.id));
    for (const questId of [...inQuestMap].filter(questId => !loaded.has(questId))) {
        delete questMap[questId];
        inQuestMap.delete(questId);
    }
    for (const quest of quests) {
        questMap[quest.id] = toQuest(quest);
        inQuestMap.add(quest.id);
    }
};

refreshHooks();

export default {
    pluginId: 'rs:dynamic_quests',
    quests: service.quests().map(toQuest),
    // Registered whether or not anything is cast or planted yet: they read the arrays above, which can fill later.
    hooks: [
        { type: 'player_init', handler: loggedIn },
        { type: 'npc_init', npcs: castKeys, handler: enteredWorld },
        { type: 'npc_interaction', npcs: castKeys, options: 'talk-to', walkTo: true, mayPass: true, handler: talk },
        { type: 'npc_death', npcs: castKeys, handler: kill },
        // No key filter: a cast member a quest turned has another NPC's key while it fights.
        { type: 'npc_defeat', handler: defeat },
        { type: 'item_on_npc', npcs: castKeys, itemIds: usedItemIds, walkTo: true, handler: use },
        // Pinned to the planted tiles, so it replaces an object's ordinary behaviour there and nowhere else.
        {
            type: 'object_interaction',
            objectIds: plantedObjectIds,
            options: plantedOptions,
            at: plantedTiles,
            walkTo: true,
            handler: search,
        },
    ],
};
