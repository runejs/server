import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { contextFor } from './context';
import { renderJournal } from './journal';
import { type QuestActor, applyEffects, conditionHolds, effectsBlocked } from './rules';
import { type Beat, type Condition, Line, OwnSagaItem, QuestCutscene, type Saga } from './schema';
import { DEFER_BACKOFF_MS, QuestService, type QuestServiceHooks, parseDeferUntil, questFolder } from './service';
import type { DynamicQuestState } from './state';
import { DynamicQuest, emptyWorld, readQuestDirectory } from './store';
import { type QuestCatalog, validateQuest, validateWorld } from './validate';

const saga: Saga = {
    id: 'dq:test_grail',
    title: 'The Test Grail',
    questTabId: 77,
    points: 2,
    premise: 'A knight has lost a cup.',
    tone: 'earnest',
    inspirations: ['Arthurian legend'],
    rules: [],
    cast: [
        { role: 'seneschal', npc: 'rs:test_knight', name: 'Sir Bedwyr', idle: 'Not now.' },
        { role: 'thief', npc: 'rs:test_thief', idle: 'What?' },
    ],
    places: [],
    items: [{ id: 'shard', item: 'rs:test_shard', as: 'a shard of the cup' }],
    acts: [
        { n: 1, title: 'The loss', goal: 'Find the shard', journal: 'Sir Bedwyr wants the shard found.' },
        { n: 2, title: 'The return', goal: 'Bring it back', journal: 'I should take the shard to Sir Bedwyr.' },
    ],
    endings: [{ id: 'restored', summary: 'The cup is whole.', journal: 'I returned the shard.' }],
    journal: { notStarted: 'I can start this quest by speaking to Sir Bedwyr in Camelot.' },
    rewards: { text: ['2 Quest Points'], xp: { prayer: 100 } },
    budget: { maxBeats: 50 },
};

const beat = (partial: Partial<Beat> & Pick<Beat, 'id' | 'entry'>): Beat => ({
    lines: [{ who: 'npc', text: 'Hello.' }],
    ...partial,
});

const beats: Beat[] = [
    beat({
        id: 'offer',
        entry: { on: { talk: 'seneschal' }, acts: [0] },
        options: [
            { id: 'yes', text: 'I will help.' },
            { id: 'no', text: 'No.', end: true },
            { id: 'horse', text: 'What horse?' },
        ],
    }),
    beat({ id: 'accepted', entry: { after: { beat: 'offer', option: 'yes' } }, effects: [{ act: 1 }], journal: 'I agreed to help.' }),
    beat({ id: 'waiting', entry: { on: { talk: 'seneschal' }, acts: [1] } }),
    beat({ id: 'waiting_insulted', entry: { on: { talk: 'seneschal' }, acts: [1], when: [{ flag: 'insulted' }] } }),
    beat({ id: 'anytime', entry: { on: { talk: 'seneschal' } } }),
    beat({ id: 'thanks', entry: { on: { talk: 'seneschal' }, acts: [2], when: [{ ending: 'restored' }] } }),
    beat({
        id: 'hand_in',
        entry: { on: { use: 'shard', on: 'seneschal' }, acts: [2] },
        effects: [{ take: 'shard' }, { complete: 'restored' }],
    }),
    beat({
        id: 'robbed',
        entry: { on: { kill: 'thief' }, acts: [1] },
        lines: [{ who: 'text', text: 'The thief drops a shard.' }],
        effects: [{ give: 'shard' }, { act: 2 }],
        journal: 'I took the shard from a thief.',
    }),
];

const catalog: QuestCatalog = {
    bossExists: id => id === 'boss:test_lord',
    npcExists: key => ['rs:test_knight', 'rs:test_thief'].includes(key),
    itemExists: key => ['rs:test_shard', 'rs:bucket'].includes(key),
};

const fakeActor = (
    inventory: Record<string, number> = {},
    slots = 28,
): QuestActor & { progress: (number | 'complete')[]; played: string[] } => {
    const progress: (number | 'complete')[] = [];
    // What played out, in order: cutscenes by id, fights as "fight"
    const played: string[] = [];
    return {
        progress,
        played,
        itemAmount: key => inventory[key] ?? 0,
        inventoryAmount: key => inventory[key] ?? 0,
        skillLevel: () => 1,
        openSlots: () => slots,
        stackable: () => false,
        give: (key, count) => (inventory[key] = (inventory[key] ?? 0) + count),
        take: (key, count) => (inventory[key] = (inventory[key] ?? 0) - count),
        setProgress: value => progress.push(value),
        message: () => undefined,
        fight: () => {
            played.push('fight');
        },
        cutscene: async id => {
            played.push(id);
        },
    };
};

const freshState = (): DynamicQuestState => ({ act: 0, flags: [], journal: [] });

describe('dynamic quest lookups', () => {
    const quest = new DynamicQuest(saga, beats);
    const holds = (state: DynamicQuestState) => (condition: Parameters<typeof conditionHolds>[3]) =>
        conditionHolds(quest, state, fakeActor(), condition);

    test('a trigger plays the beat for the act, specific acts before any-act beats', () => {
        expect(quest.triggerBeat(0, { talk: 'seneschal' }, holds(freshState()))?.id).toBe('offer');
        expect(quest.triggerBeat(1, { talk: 'seneschal' }, holds({ ...freshState(), act: 1 }))?.id).toBe('waiting');
        expect(quest.triggerBeat(2, { talk: 'seneschal' }, holds({ ...freshState(), act: 2 }))?.id).toBe('anytime');
    });

    test('the beat with more conditions wins when they hold, so a flag the player set changes the answer', () => {
        const insulted = { ...freshState(), act: 1, flags: ['insulted'] };
        expect(quest.triggerBeat(1, { talk: 'seneschal' }, holds(insulted))?.id).toBe('waiting_insulted');
    });

    test('after the quest, the cast answers by how it ended', () => {
        const ended = { ...freshState(), act: 2, ending: 'restored' };
        expect(quest.triggerBeat(2, { talk: 'seneschal' }, holds(ended))?.id).toBe('thanks');
    });

    test('a saga item id and its config key are the same use trigger', () => {
        const state = { ...freshState(), act: 2 };
        expect(quest.triggerBeat(2, { use: 'shard', on: 'seneschal' }, holds(state))?.id).toBe('hand_in');
        expect(quest.triggerBeat(2, { use: 'rs:test_shard', on: 'seneschal' }, holds(state))?.id).toBe('hand_in');
    });

    test('an option leads to the beat that follows it, or to nothing: a frontier', () => {
        const offer = quest.beat('offer')!;
        expect(quest.continuation(offer, 'yes')?.id).toBe('accepted');
        expect(quest.continuation(offer, 'horse')).toBeNull();
    });
});

describe('dynamic quest validation', () => {
    test('the fixture is valid, and the unwritten option is a frontier warning', () => {
        const findings = validateQuest(new DynamicQuest(saga, beats), catalog);
        expect(findings.filter(finding => finding.severity === 'error')).toEqual([]);
        expect(findings).toContainEqual({
            severity: 'warning',
            where: 'beat offer option horse',
            message: 'nothing follows this option yet: a frontier',
        });
    });

    test('names that do not resolve are errors', () => {
        const broken = [
            ...beats,
            beat({ id: 'ghost', entry: { on: { talk: 'merlin' } } }),
            beat({ id: 'gift', entry: { on: { talk: 'thief' } }, effects: [{ give: 'excalibur' }, { complete: 'smashed' }] }),
            beat({ id: 'orphan', entry: { after: { beat: 'offer', option: 'no' } } }),
            beat({ id: 'unknown', entry: { on: { talk: 'thief' }, when: [{ hasItem: 'rs:no_such_item' }] } }),
            beat({
                id: 'pictured',
                entry: { on: { use: 'shard', on: 'thief' } },
                lines: [{ who: 'item', item: 'chalice', text: 'A cup that is not there.' }],
            }),
        ];
        const messages = validateQuest(new DynamicQuest(saga, broken), catalog)
            .filter(finding => finding.severity === 'error')
            .map(finding => `${finding.where}: ${finding.message}`);

        expect(messages).toEqual([
            'beat ghost: merlin is not a cast role',
            "beat gift: excalibur is not one of the saga's items; only those can be given",
            "beat gift: smashed is not one of the saga's endings",
            'beat orphan: follows option no, which already ends the conversation',
            'beat unknown: rs:no_such_item is not a configured item',
            "beat pictured.lines[0].item: chalice is not one of the saga's items",
        ]);
    });

    test('an item line names its item, and only item lines do', () => {
        const parse = (line: unknown) => Line.safeParse(line).success;
        expect(parse({ who: 'item', item: 'shard', text: 'The shard glints.' })).toBe(true);
        expect(parse({ who: 'item', item: 'rs:bronze_sword', text: 'A plain sword.' })).toBe(true);
        expect(parse({ who: 'item', text: 'Something glints.' })).toBe(false);
        expect(parse({ who: 'text', item: 'shard', text: 'The shard glints.' })).toBe(false);
    });

    test('a fight needs the cast member present, ends the conversation, and turns into an NPC that exists', () => {
        const fights = [
            ...beats,
            beat({ id: 'duel', entry: { on: { talk: 'thief' }, acts: [2] }, effects: [{ fight: true, as: 'rs:test_knight' }] }),
            beat({
                id: 'duel_talk',
                entry: { on: { talk: 'thief' }, acts: [1], when: [{ flag: 'x' }] },
                effects: [{ fight: true, as: 'rs:no_such_npc' }],
                options: [
                    { id: 'a', text: 'A', end: true },
                    { id: 'b', text: 'B', end: true },
                ],
            }),
            beat({
                id: 'after_kill',
                entry: { on: { kill: 'seneschal' }, acts: [2] },
                lines: [{ who: 'text', text: 'It stirs.' }],
                effects: [{ fight: true }],
            }),
            beat({ id: 'yielded', entry: { on: { defeat: 'thief' }, acts: [2] } }),
            beat({ id: 'ghost_yield', entry: { on: { defeat: 'merlin' } } }),
            beat({
                id: 'lord',
                entry: { on: { talk: 'thief' }, acts: [1], when: [{ flag: 'y' }] },
                effects: [{ fight: true, boss: 'boss:nobody' }],
            }),
            beat({
                id: 'lord_outside',
                entry: { on: { talk: 'thief' }, acts: [1], when: [{ flag: 'z' }] },
                effects: [{ fight: true, boss: 'boss:test_lord', arena: false }],
            }),
        ];
        const messages = validateQuest(new DynamicQuest(saga, fights), catalog)
            .filter(finding => finding.severity === 'error')
            .map(finding => `${finding.where}: ${finding.message}`);

        expect(messages).toEqual([
            'beat duel_talk: rs:no_such_npc is not a configured NPC',
            'beat duel_talk: a beat that starts a fight cannot offer options: the fight ends the conversation',
            'beat after_kill: a fight needs the cast member standing there; it cannot follow a kill or a defeat',
            'beat ghost_yield: merlin is not a cast role',
            'beat lord: boss:nobody is not a defined boss',
            'beat lord_outside: a boss is always fought in an arena',
        ]);
    });

    test('a defeat beat is found like any trigger', () => {
        const quest = new DynamicQuest(saga, [...beats, beat({ id: 'yielded', entry: { on: { defeat: 'thief' }, acts: [2] } })]);
        expect(quest.triggerBeat(2, { defeat: 'thief' }, () => true)?.id).toBe('yielded');
        expect(quest.triggerBeat(1, { defeat: 'thief' }, () => true)).toBeNull();
    });

    test('two beats claiming the same entry are an error, so the graph never depends on load order', () => {
        const twice = [...beats, beat({ id: 'waiting_again', entry: { on: { talk: 'seneschal' }, acts: [1] } })];
        const errors = validateQuest(new DynamicQuest(saga, twice), catalog).filter(finding => finding.severity === 'error');
        expect(errors.map(finding => finding.where)).toEqual(['beat waiting_again']);
    });

    test('an act with a boss ends only through the defeat of a cast member who sent the player into it', () => {
        const milestone: Saga = { ...saga, acts: [{ ...saga.acts[0], boss: 'boss:test_lord' }, saga.acts[1]] };
        const challenge = beat({
            id: 'challenge',
            entry: { on: { talk: 'thief' }, acts: [1] },
            effects: [{ fight: true, boss: 'boss:test_lord' }],
        });
        const won = beat({
            id: 'won',
            entry: { on: { defeat: 'thief' }, acts: [1] },
            lines: [{ who: 'npc', text: 'Fine, have it.' }],
            effects: [{ give: 'shard' }, { act: 2 }],
        });
        const errorsOf = (list: Beat[], sagaOf = milestone) =>
            validateQuest(new DynamicQuest(sagaOf, list), catalog)
                .filter(finding => finding.severity === 'error')
                .map(finding => `${finding.where}: ${finding.message}`);
        const robbedless = beats.filter(candidate => candidate.id !== 'robbed');

        expect(errorsOf([...robbedless, challenge, won])).toEqual([]);
        expect(errorsOf([...beats, challenge, won])).toEqual([
            'beat robbed: moves on from act 1, which ends only by beating boss:test_lord: only the defeat beat of a cast member who sent the player into that fight may',
        ]);
        expect(errorsOf(robbedless)).toEqual([
            "acts[0]: act 1 ends at boss:test_lord, but no cast member's beat in it sends the player into that fight",
        ]);
        expect(
            errorsOf([...robbedless, challenge, won], { ...milestone, acts: [{ ...saga.acts[0], boss: 'boss:nobody' }, saga.acts[1]] }),
        ).toContain('acts[0]: boss:nobody is not a configured boss');
    });

    test('a quest that can never start is an error', () => {
        const noStart = beats.filter(candidate => candidate.id !== 'accepted' && candidate.id !== 'robbed');
        const errors = validateQuest(new DynamicQuest(saga, noStart), catalog).filter(finding => finding.severity === 'error');
        expect(errors.map(finding => finding.message)).toContain('no beat moves to act 1, so the quest can never start');
    });
});

describe('dynamic quest rules', () => {
    const quest = new DynamicQuest(saga, beats);

    test('effects move the act, set flags, give and take, and complete', () => {
        const state = freshState();
        const actor = fakeActor();
        applyEffects(quest, state, actor, [{ act: 1 }, { setFlag: 'met' }, { give: 'shard' }]);
        expect(state).toMatchObject({ act: 1, flags: ['met'] });
        expect(actor.itemAmount('rs:test_shard')).toBe(1);

        applyEffects(quest, state, actor, [{ take: 'shard' }, { complete: 'restored' }]);
        expect(actor.itemAmount('rs:test_shard')).toBe(0);
        expect(state.ending).toBe('restored');
        expect(actor.progress).toEqual([1, 'complete']);
    });

    test('a fight effect turns the cast member on the player', () => {
        const fought: unknown[] = [];
        const actor = { ...fakeActor(), fight: (options: unknown) => fought.push(options) };
        applyEffects(quest, freshState(), actor, [
            { fight: true, as: 'rs:test_knight' },
            { fight: true, arena: false },
            { fight: true, boss: 'boss:test_lord' },
        ]);
        // A fight is in an arena unless the beat says otherwise.
        expect(fought).toEqual([
            { as: 'rs:test_knight', arena: true, boss: undefined },
            { as: undefined, arena: false, boss: undefined },
            { as: undefined, arena: true, boss: 'boss:test_lord' },
        ]);
    });

    test('effects are all or nothing: a full inventory or a missing item blocks them', () => {
        expect(effectsBlocked(quest, fakeActor({}, 0), [{ give: 'shard' }])).toBe("You don't have enough inventory space.");
        expect(effectsBlocked(quest, fakeActor(), [{ take: 'shard' }])).toBe('You need to be carrying that in your inventory.');
        // Taking frees the slot that the gift needs.
        expect(effectsBlocked(quest, fakeActor({ 'rs:bucket': 1 }, 0), [{ take: 'rs:bucket' }, { give: 'shard' }])).toBeNull();
    });
});

describe('dynamic quest journal', () => {
    const quest = new DynamicQuest(saga, beats);

    test('shows how to start, then what the player did and the current act, then the ending', () => {
        expect(renderJournal(quest, freshState())).toContain('speaking to Sir Bedwyr');

        const midway: DynamicQuestState = { act: 2, flags: [], journal: ['accepted', 'robbed'] };
        expect(renderJournal(quest, midway).split('\n')).toEqual([
            '<str><col=000000>I agreed to help.</col></str>',
            '<str><col=000000>I took the shard from a thief.</col></str>',
            '<col=000080>I should take the shard to Sir Bedwyr.</col>',
        ]);

        const done: DynamicQuestState = { ...midway, ending: 'restored' };
        expect(renderJournal(quest, done)).toContain('QUEST COMPLETE!');
    });
});

describe('dynamic quest files', () => {
    test('a quest directory loads, and a schema problem names the file and the field', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-'));
        mkdirSync(join(root, 'beats'));
        writeFileSync(join(root, 'saga.json'), JSON.stringify(saga));
        writeFileSync(join(root, 'beats', 'act0.json'), JSON.stringify(beats.slice(0, 2)));
        writeFileSync(join(root, 'beats', 'act1.json'), JSON.stringify(beats[2]));

        const loaded = readQuestDirectory(root);
        expect(loaded.problems).toEqual([]);
        expect(loaded.quest?.list.map(candidate => candidate.id)).toEqual(['offer', 'accepted', 'waiting']);

        writeFileSync(join(root, 'beats', 'bad.json'), JSON.stringify({ id: 'Bad Id', entry: { on: { talk: 'seneschal' } }, lines: [] }));
        const broken = readQuestDirectory(root);
        expect(broken.quest).toBeNull();
        expect(broken.problems.some(problem => problem.includes('bad.json: id:'))).toBe(true);
        expect(broken.problems.some(problem => problem.includes('bad.json: lines:'))).toBe(true);
    });
});

describe('the quest service', () => {
    const offerHorse = { quest: saga.id, kind: 'option' as const, beat: 'offer', option: 'horse' };
    const act1 = (flags: string[] = []): DynamicQuestState => ({ act: 1, flags, journal: [], played: ['offer', 'accepted'] });

    const setup = (hooks: QuestServiceHooks = {}) => {
        const root = mkdtempSync(join(tmpdir(), 'dq-service-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        let clock = 1000;
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
            {
                now: () => clock++,
                ...hooks,
            },
        );
        const advance = (ms: number) => {
            clock += ms;
        };
        return { service, questDirectory, root, advance };
    };

    const horseBeat = (id = 'horse_answer'): Beat => ({
        id,
        entry: { after: { beat: 'offer', option: 'horse' } },
        lines: [{ who: 'npc', text: 'The horse is a figure of speech.' }],
    });

    test('a frontier is recorded once per player, and waiting at it outranks a prefetch', () => {
        const { service } = setup();
        const prefetched = service.reached('alice', offerHorse, act1(), 'prefetch');
        const trigger = { quest: saga.id, kind: 'trigger' as const, act: 1, trigger: { talk: 'thief' }, flags: [] };
        service.reached('alice', trigger, act1(), 'waiting');
        expect(service.reached('alice', offerHorse, act1(), 'waiting').id).toBe(prefetched.id);
        expect(service.list()).toHaveLength(2);

        // Both are waiting now, so the older one comes first.
        expect(service.next()?.id).toBe(prefetched.id);
        expect(service.next()?.frontier.kind).toBe('trigger');
        expect(service.next()).toBeNull();
    });

    test('a staged beat must answer the frontier it was claimed for', () => {
        const { service } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const wrong = { ...horseBeat(), entry: { after: { beat: 'offer', option: 'yes' } } };
        expect(service.stage(record.id, wrong).errors[0].message).toContain('"option": "horse"');

        const reused = { ...horseBeat(), id: 'offer' };
        expect(service.stage(record.id, reused).errors[0].message).toContain('already used');
    });

    test('a staged beat cannot skip acts or end the quest early', () => {
        const { service } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const skipping = { ...horseBeat(), effects: [{ act: 3 }] };
        expect(service.stage(record.id, skipping).errors[0].message).toContain('act 2 at most');

        const ending = { ...horseBeat(), effects: [{ complete: 'restored' }] };
        expect(service.stage(record.id, ending).errors[0].message).toContain('only be completed from its last act');
    });

    test('staging a beat, and rejecting it, tell the plugin what can play changed: its items and what it listens for', () => {
        let changes = 0;
        const { service } = setup({ playChanged: () => changes++ });
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        expect(service.stage(record.id, { ...horseBeat(), effects: [{ act: 9 }] }).staged).toBe(false);
        expect(changes).toBe(0);
        expect(service.stage(record.id, horseBeat()).staged).toBe(true);
        expect(changes).toBe(1);
        service.reject(saga.id, 'alice', 'horse_answer', 'not the tone');
        expect(changes).toBe(2);
    });

    test('a deferred frontier is queued again after a while, its reason kept, and so is a claim nobody answered', () => {
        const { service, advance } = setup();
        const deferred = service.reached('alice', offerHorse, act1(), 'waiting');
        service.defer(deferred.id, 'the saga needs a horse first');
        const claimed = service.reached('bob', offerHorse, act1(), 'waiting');
        expect(service.next('bob')?.id).toBe(claimed.id);
        expect(service.next()).toBeNull();

        advance(DEFER_BACKOFF_MS[0] + 1);
        expect(
            service
                .list({ status: 'queued' })
                .map(record => record.id)
                .sort(),
        ).toEqual([deferred.id, claimed.id].sort());
        expect(service.frontier(deferred.id)?.reason).toBe('deferred earlier: the saga needs a horse first');
        expect(service.next('alice')?.id).toBe(deferred.id);
    });

    test('a frontier given back again waits longer each time: 30 minutes, 2 hours, 8 hours, then a day', () => {
        const { service, advance } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const status = () => service.frontier(record.id)?.status;
        const HOUR = 60 * 60 * 1000;
        for (const wait of [0.5 * HOUR, 2 * HOUR, 8 * HOUR, 24 * HOUR, 24 * HOUR]) {
            service.defer(record.id, 'still waiting on the keeper');
            advance(wait - 1000);
            expect(status()).toBe('deferred');
            advance(2000);
            expect(status()).toBe('queued');
        }
        expect(service.frontier(record.id)).toMatchObject({ deferrals: 5, reason: 'deferred earlier: still waiting on the keeper' });
    });

    test('a deferral is queued again at once when its quest changes or its player moves on, and starts over', () => {
        const { service, questDirectory } = setup();
        const alice = service.reached('alice', offerHorse, act1(), 'waiting');
        const bob = service.reached(
            'bob',
            { quest: saga.id, kind: 'trigger', act: 1, trigger: { talk: 'thief' }, flags: [] },
            act1(),
            'waiting',
        );
        const carol = service.reached('carol', offerHorse, act1(), 'waiting');
        service.defer(bob.id, 'needs a thief beat first');
        service.defer(bob.id, 'needs a thief beat first');
        service.defer(carol.id, 'carol is nowhere near it');

        // A merge in the quest wakes every deferral in it that the merged beat does not answer
        expect(service.stage(alice.id, horseBeat()).staged).toBe(true);
        expect(service.merge(saga.id, 'alice', 'horse_answer')).toEqual([]);
        expect(service.frontier(bob.id)).toMatchObject({
            status: 'queued',
            reason: 'deferred earlier: needs a thief beat first; queued again: beat horse_answer was merged',
        });
        expect(service.frontier(bob.id)?.deferrals).toBeUndefined();
        // Carol's frontier was the one the merged beat answers
        expect(service.frontier(carol.id)?.status).toBe('staged');

        // A reload wakes them only when it changed the quest
        service.defer(bob.id, 'again');
        const loaded = { quest: service.quests()[0], directory: questDirectory, world: emptyWorld() };
        service.reload([loaded]);
        expect(service.frontier(bob.id)?.status).toBe('deferred');
        service.reload([
            { ...loaded, quest: new DynamicQuest({ ...saga, premise: 'A knight has lost two cups.' }, [...loaded.quest.list]) },
        ]);
        expect(service.frontier(bob.id)?.status).toBe('queued');

        // The player moving on wakes their own deferrals in the quest, nobody else's
        service.defer(bob.id, 'later');
        service.progressed('alice', saga.id, 2);
        expect(service.frontier(bob.id)?.status).toBe('deferred');
        service.progressed('bob', saga.id, 2);
        expect(service.frontier(bob.id)?.status).toBe('queued');
    });

    test('a game master may say what a deferral waits for: an act, or a time, in place of the wait', () => {
        const { service, advance } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const status = () => service.frontier(record.id)?.status;

        service.defer(record.id, 'only makes sense once the shard is found', parseDeferUntil('after act 2'));
        advance(3 * 24 * 60 * 60 * 1000);
        expect(status()).toBe('deferred');
        service.progressed('alice', saga.id, 1);
        expect(status()).toBe('deferred');
        service.progressed('alice', saga.id, 2);
        expect(status()).toBe('queued');

        const now = service.frontier(record.id)!.createdAt + 3 * 24 * 60 * 60 * 1000;
        service.defer(record.id, 'after the weekend event', { at: now + 5 * 60 * 60 * 1000 });
        advance(DEFER_BACKOFF_MS[0] + 1);
        expect(status()).toBe('deferred');
        advance(5 * 60 * 60 * 1000);
        expect(status()).toBe('queued');
    });

    test('reads a game master\'s "until": an act, a time, or an error', () => {
        expect(parseDeferUntil('after act 2')).toEqual({ act: 2 });
        expect(parseDeferUntil('Act 3')).toEqual({ act: 3 });
        expect(parseDeferUntil({ act: 1 })).toEqual({ act: 1 });
        expect(parseDeferUntil('2026-12-19T12:00:00Z')).toEqual({ at: Date.parse('2026-12-19T12:00:00Z') });
        expect(parseDeferUntil(1_800_000_000_000)).toEqual({ at: 1_800_000_000_000 });
        expect(parseDeferUntil(undefined)).toBeUndefined();
        expect(() => parseDeferUntil('when the moon is full')).toThrow(/neither/);
        expect(() => parseDeferUntil({ act: 0 })).toThrow(/act number/);
    });

    test("a merged beat answers another player's deferred frontier too", () => {
        const { service } = setup();
        const alice = service.reached('alice', offerHorse, act1(), 'waiting');
        const bob = service.reached('bob', offerHorse, act1(), 'waiting');
        service.defer(bob.id, 'waiting for the keeper');
        expect(service.stage(alice.id, horseBeat()).staged).toBe(true);
        expect(service.merge(saga.id, 'alice', 'horse_answer')).toEqual([]);
        expect(service.frontier(bob.id)).toMatchObject({ status: 'staged', beat: 'horse_answer' });
    });

    test('a beat staged before the act order was checked is held to it at merge', () => {
        const { service, root } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        expect(service.stage(record.id, horseBeat()).staged).toBe(true);
        // Rewritten on disk as a beat staged without the check would be: it skips an act
        const file = join(root, 'staging', questFolder(saga.id), 'alice', 'horse_answer.json');
        const staged = JSON.parse(readFileSync(file, 'utf8'));
        writeFileSync(file, JSON.stringify({ ...staged, beat: { ...staged.beat, effects: [{ act: 3 }] } }));
        expect(service.merge(saga.id, 'alice', 'horse_answer')[0]).toMatchObject({ where: 'beat.effects' });
    });

    test('an item another player has staged as something else is refused, the same declaration is not', () => {
        const { service } = setup();
        const cup = { id: 'cup', clone: 'rs:bucket', name: "Bedwyr's cup", as: 'the lost cup' };
        const alice = service.reached('alice', offerHorse, act1(), 'waiting');
        const bob = service.reached('bob', offerHorse, act1(), 'waiting');
        const carol = service.reached('carol', offerHorse, act1(), 'waiting');
        expect(service.stage(alice.id, { ...horseBeat('alice_cup'), items: [cup] }).staged).toBe(true);
        const other = service.stage(bob.id, { ...horseBeat('bob_cup'), items: [{ ...cup, clone: 'rs:test_shard' }] });
        expect(other.errors).toEqual([expect.objectContaining({ where: 'beat.items', message: expect.stringContaining('alice_cup') })]);
        expect(service.stage(carol.id, { ...horseBeat('carol_cup'), items: [cup] }).staged).toBe(true);
    });

    test("a dropped quest's frontiers leave every queue, and come back when it loads again", () => {
        const { service, questDirectory } = setup();
        const loaded = { quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() };
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        service.reload([]);
        expect(service.next()).toBeNull();
        expect(service.list({ status: 'queued' })).toEqual([]);
        expect(service.list({ parked: true }).map(each => each.id)).toEqual([record.id]);
        expect(service.stage(record.id, horseBeat()).errors[0].message).toContain('is not loaded');
        expect(() => service.defer(record.id, 'no')).toThrow(/is not loaded/);

        service.reload([loaded]);
        expect(service.list({ parked: true })).toEqual([]);
        expect(service.next()?.id).toBe(record.id);
    });

    test('a reload drops from canon a quest that no longer loads', () => {
        const { service, questDirectory } = setup();
        const other = { ...saga, id: 'dq:test_other', questTabId: 78 };
        service.reload([
            { quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() },
            { quest: new DynamicQuest(other, beats), directory: questDirectory, world: emptyWorld() },
        ]);
        expect(service.quests().map(quest => quest.id)).toEqual([saga.id, other.id]);
        expect(service.reload([{ quest: new DynamicQuest(other, beats), directory: questDirectory, world: emptyWorld() }])).toEqual({
            reloaded: [other.id],
            dropped: [saga.id],
        });
        expect(service.quests().map(quest => quest.id)).toEqual([other.id]);
        expect(() => service.questFor('alice', saga.id)).toThrow();
    });

    test('a trigger beat must name the act and hold for the player who reached it', () => {
        const { service } = setup();
        const trigger = { quest: saga.id, kind: 'trigger' as const, act: 1, trigger: { talk: 'thief' }, flags: ['met'] };
        const record = service.reached('alice', trigger, act1(['met']), 'waiting');
        const beat = (when: Condition[]): Beat => ({
            id: 'thief_talk',
            entry: { on: { talk: 'thief' }, acts: [1], when },
            lines: [{ who: 'npc', text: 'Nothing to see here.' }],
        });
        expect(service.stage(record.id, beat([{ flag: 'insulted' }])).errors[0].message).toContain('does not hold');
        expect(service.stage(record.id, beat([{ flag: 'met' }])).staged).toBe(true);
    });

    test('a staged beat plays for its own player at once, and for others once merged', () => {
        const { service, questDirectory } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const result = service.stage(record.id, horseBeat());
        expect(result).toEqual({ staged: true, beat: 'horse_answer', errors: [] });
        expect(service.frontier(record.id)?.status).toBe('staged');

        const offerFor = (player: string) => service.questFor(player, saga.id).beat('offer')!;
        expect(service.questFor('alice', saga.id).continuation(offerFor('alice'), 'horse')?.id).toBe('horse_answer');
        expect(service.questFor('bob', saga.id).continuation(offerFor('bob'), 'horse')).toBeNull();

        expect(service.staged().map(file => file.beat.id)).toEqual(['horse_answer']);
        expect(service.merge(saga.id, 'alice', 'horse_answer')).toEqual([]);
        expect(service.questFor('bob', saga.id).continuation(offerFor('bob'), 'horse')?.id).toBe('horse_answer');
        expect(JSON.parse(readFileSync(join(questDirectory, 'beats', 'grown-horse_answer.json'), 'utf8')).id).toBe('horse_answer');
        expect(service.staged()).toEqual([]);
    });

    test('a rejected beat stops playing, stays readable, and its frontier goes back to the queue', () => {
        const { service } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        service.stage(record.id, horseBeat());
        service.reject(saga.id, 'alice', 'horse_answer', 'off tone');

        const quest = service.questFor('alice', saga.id);
        expect(quest.continuation(quest.beat('offer')!, 'horse')).toBeNull();
        expect(quest.beat('horse_answer')).toBeDefined();
        expect(service.frontier(record.id)).toMatchObject({ status: 'queued', reason: 'rejected: off tone' });
    });

    test('the context pack gives the entry to write, the role, the path and the neighbours', () => {
        const { service } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const pack = contextFor(service.questFor('alice', saga.id), record);
        expect(pack.write.entry).toEqual({ after: { beat: 'offer', option: 'horse' } });
        expect(pack.role).toBe('seneschal');
        expect(pack.frontier.optionText).toBe('What horse?');
        expect(pack.path.map(beat => beat.id)).toEqual(['offer', 'accepted']);
        expect(pack.neighbours.map(beat => beat.id)).toEqual(['accepted']);
        expect(pack.schema).toHaveProperty('properties.entry');
    });

    test("a frontier another player's staged beat answers waits for the keeper instead of a second beat", () => {
        const { service } = setup();
        const alices = service.reached('alice', offerHorse, act1(), 'waiting');
        service.stage(alices.id, horseBeat());

        const bobs = service.reached('bob', offerHorse, act1(), 'waiting');
        expect(bobs).toMatchObject({ status: 'ruling', beat: 'horse_answer', stagedBy: 'alice' });
        expect(service.next('bob')).toBeNull();
        expect(service.staged().map(file => [file.beat.id, file.wantedBy])).toEqual([['horse_answer', ['bob']]]);
    });

    test('merging the beat answers everyone waiting on it, and tells those who wait', () => {
        const answered: string[] = [];
        const root = mkdtempSync(join(tmpdir(), 'dq-service-'));
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: join(root, 'quest'), world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
            {
                answered: record => answered.push(record.player),
            },
        );
        const alices = service.reached('alice', offerHorse, act1(), 'prefetch');
        // Carol reached it before Alice's game master answered, so hers is an ordinary queued frontier.
        const carols = service.reached('carol', offerHorse, act1(), 'waiting');
        service.stage(alices.id, horseBeat());
        const bobs = service.reached('bob', offerHorse, act1(), 'waiting');

        service.merge(saga.id, 'alice', 'horse_answer');
        expect(service.frontier(bobs.id)).toMatchObject({ status: 'staged', beat: 'horse_answer' });
        expect(service.frontier(carols.id)).toMatchObject({ status: 'staged', beat: 'horse_answer' });
        expect(answered.sort()).toEqual(['bob', 'carol']);
    });

    test('rejecting the beat sends those waiting on it to their own game master', () => {
        const { service } = setup();
        const alices = service.reached('alice', offerHorse, act1(), 'waiting');
        service.stage(alices.id, horseBeat());
        const bobs = service.reached('bob', offerHorse, act1(), 'waiting');

        service.reject(saga.id, 'alice', 'horse_answer', 'off tone');
        expect(service.frontier(bobs.id)).toMatchObject({ status: 'queued', reason: 'rejected: off tone' });
        expect(service.frontier(bobs.id)?.beat).toBeUndefined();
        expect(service.next('bob')?.id).toBe(bobs.id);
    });

    test('the queue survives a restart', () => {
        const { service, root, questDirectory } = setup();
        const record = service.reached('alice', offerHorse, act1(), 'waiting');
        const again = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );
        expect(again.frontier(record.id)?.frontier).toEqual(offerHorse);
    });
});

describe('new versions of beats', () => {
    // A second version of the offer, adding a question; the old options keep their ids.
    const offerV2: Beat = {
        id: 'offer_v2',
        supersedes: 'offer',
        entry: { on: { talk: 'seneschal' }, acts: [0] },
        lines: [{ who: 'npc', text: 'Hello again.' }],
        options: [
            { id: 'yes', text: 'I will help.' },
            { id: 'no', text: 'No.', end: true },
            { id: 'horse', text: 'What horse?' },
            { id: 'what_horse', text: "What's a horse?" },
        ],
    };

    test('the new version answers its entry, and what followed the old options still follows', () => {
        const quest = new DynamicQuest(saga, [...beats, offerV2]);
        expect(quest.triggerBeat(0, { talk: 'seneschal' }, () => true)?.id).toBe('offer_v2');
        // A conversation in either version finds the beat that follows "yes".
        expect(quest.continuation(quest.beat('offer_v2')!, 'yes')?.id).toBe('accepted');
        expect(quest.continuation(quest.beat('offer')!, 'yes')?.id).toBe('accepted');
        expect(quest.continuation(quest.beat('offer_v2')!, 'what_horse')).toBeNull();
        expect(validateQuest(quest, catalog).filter(finding => finding.severity === 'error')).toEqual([]);
    });

    test('a new version must keep the entry, and a beat is replaced by one version only', () => {
        const moved = { ...offerV2, entry: { on: { talk: 'thief' }, acts: [0] } } as Beat;
        const rival = { ...offerV2, id: 'offer_v2b' };
        const errors = validateQuest(new DynamicQuest(saga, [...beats, moved, rival]), catalog)
            .filter(finding => finding.severity === 'error')
            .map(finding => `${finding.where}: ${finding.message}`);
        expect(errors).toEqual(
            expect.arrayContaining([
                'beat offer_v2: supersedes offer but enters differently: a new version must keep the entry',
                'beat offer_v2: offer is already superseded by offer_v2b',
            ]),
        );
    });
});

describe('planted objects', () => {
    const bookcase = { object: 380, at: { x: 2759, y: 3517, level: 1 }, option: 'Search' };
    const plantedBeat = (lines: Beat['lines']): Beat => ({
        id: 'bestiary',
        entry: { on: bookcase, acts: [1], when: [{ flag: 'heard_dragon' }] },
        lines,
    });

    test('a planted beat answers only its object, on its tile, with its option, in the right state', () => {
        const quest = new DynamicQuest(saga, [...beats, plantedBeat([{ who: 'text', text: 'A bestiary of dragons.' }])]);
        const holds = (flags: string[]) => (condition: Condition) => 'flag' in condition && flags.includes(condition.flag);
        expect(quest.triggerBeat(1, { ...bookcase, option: 'search' }, holds(['heard_dragon']))?.id).toBe('bestiary');
        expect(quest.triggerBeat(1, bookcase, holds([]))).toBeNull();
        expect(quest.triggerBeat(1, { ...bookcase, at: { x: 2763, y: 3517, level: 1 } }, holds(['heard_dragon']))).toBeNull();
    });

    test('a planted object has nobody to speak, and must be where the beat says', () => {
        const objectCatalog = { ...catalog, objectAt: () => false };
        const errors = validateQuest(new DynamicQuest(saga, [...beats, plantedBeat([{ who: 'npc', text: 'Boo.' }])]), objectCatalog)
            .filter(finding => finding.severity === 'error')
            .map(finding => finding.message);
        expect(errors).toEqual([
            'no object 380 with option Search at 2759,3517,1',
            'a planted object has no cast member to speak: use text or player lines',
        ]);
    });

    test('a planted beat keeps the act order in every act it can play in', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-plant-acts-'));
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: join(root, 'quest'), world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );
        const skipping = { ...plantedBeat([{ who: 'text', text: 'A map.' }]), effects: [{ act: 3 }] };
        expect(service.plant(saga.id, 'alice', skipping).errors[0].message).toContain('act 2 at most');
        // Unnarrowed, it can play in act 0, where moving to act 2 skips one
        const anyAct = { ...skipping, entry: { on: bookcase }, effects: [{ act: 2 }] };
        expect(service.plant(saga.id, 'alice', anyAct).errors[0].message).toMatch(/can play in act 0.*name the acts/);
        expect(service.plant(saga.id, 'alice', { ...anyAct, entry: { on: bookcase, acts: [1] } }).staged).toBe(true);
    });

    test('the service plants for a player, supersedes into canon, refuses a game master superseding, and reloads', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-hot-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        let changes = 0;
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
            {
                playChanged: () => changes++,
            },
        );

        expect(service.plant(saga.id, 'alice', plantedBeat([{ who: 'text', text: 'A bestiary of dragons.' }]))).toEqual({
            staged: true,
            beat: 'bestiary',
            errors: [],
        });
        expect(service.questFor('alice', saga.id).beat('bestiary')).toBeDefined();
        expect(service.questFor('bob', saga.id).beat('bestiary')).toBeUndefined();

        const offerV2: Beat = { ...beats[0], id: 'offer_v2', supersedes: 'offer', lines: [{ who: 'npc', text: 'Again.' }] };
        expect(service.supersede(saga.id, offerV2)).toEqual([]);
        expect(service.questFor('bob', saga.id).triggerBeat(0, { talk: 'seneschal' }, () => true)?.id).toBe('offer_v2');
        expect(JSON.parse(readFileSync(join(questDirectory, 'beats', 'grown-offer_v2.json'), 'utf8')).supersedes).toBe('offer');

        const record = service.reached('alice', { quest: saga.id, kind: 'option', beat: 'offer', option: 'horse' }, act1(), 'waiting');
        const sneaky = {
            id: 'sneaky',
            supersedes: 'accepted',
            entry: { after: { beat: 'offer', option: 'horse' } },
            lines: [{ who: 'npc', text: 'x' }],
        };
        expect(service.stage(record.id, sneaky).errors[0].where).toBe('beat.supersedes');

        expect(service.reload([{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }])).toEqual({
            reloaded: [saga.id],
            dropped: [],
        });
        expect(service.questFor('bob', saga.id).triggerBeat(0, { talk: 'seneschal' }, () => true)?.id).toBe('offer');
        expect(changes).toBe(3);
    });

    const act1 = (): DynamicQuestState => ({ act: 1, flags: [], journal: [], played: [] });
});

describe('quest worlds', () => {
    test('the keeper adds and redraws areas in world.json, and a quest reads it back', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-world-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        writeFileSync(join(questDirectory, 'saga.json'), JSON.stringify(saga));
        writeFileSync(join(questDirectory, 'beats', 'all.json'), JSON.stringify(beats));
        let changes = 0;
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
            { playChanged: () => changes++ },
        );
        const hall = { id: 'hall', description: 'The hall', from: { x: 2744, y: 3488 }, to: { x: 2767, y: 3511 } };

        expect(service.setArea(saga.id, hall)).toEqual([]);
        expect(service.setArea(saga.id, { ...hall, to: { x: 2775, y: 3519 } })).toEqual([]);
        expect(service.setArea(saga.id, { ...hall, id: 'everything', to: { x: 3744, y: 3519 } })[0].message).toContain('at most');
        expect(service.setArea(saga.id, { id: 'hall' })[0].where).toBe('area.description');

        expect(service.world(saga.id).areas).toEqual([{ ...hall, to: { x: 2775, y: 3519 } }]);

        const home = { at: { x: 2749, y: 3496, level: 1 }, radius: 2, reason: 'he keeps the chapel' };
        expect(service.setHome(saga.id, 'seneschal', home)).toEqual([]);
        expect(service.setHome(saga.id, 'seneschal', { ...home, at: { x: 2749, y: 3496, level: 1 }, radius: 3 })).toEqual([]);
        expect(service.setHome(saga.id, 'seneschal', { at: home.at })[0].where).toBe('home.reason');
        expect(service.world(saga.id).homes).toEqual([{ role: 'seneschal', ...home, radius: 3 }]);
        expect(readQuestDirectory(questDirectory).world).toEqual(service.world(saga.id));
        expect(service.setHome(saga.id, 'seneschal', null)).toEqual([]);
        expect(service.world(saga.id).homes).toEqual([]);
        expect(changes).toBe(5);
    });

    test('areas have unique ids, corners the right way round, and are not the whole map', () => {
        const hall = { id: 'hall', description: 'The hall', from: { x: 2744, y: 3480 }, to: { x: 2775, y: 3519 } };
        const messages = validateWorld(
            {
                areas: [
                    hall,
                    { ...hall, from: { x: 2775, y: 3480 }, to: { x: 2744, y: 3519 } },
                    { id: 'kingdom', description: 'Everything', from: { x: 2000, y: 3000 }, to: { x: 3000, y: 3100 } },
                ],
            },
            new DynamicQuest(saga, beats),
            catalog,
        ).map(finding => `${finding.where}: ${finding.message}`);
        expect(messages).toEqual([
            'world.areas[1] hall: another area already has this id',
            'world.areas[1] hall: "from" is the south-west corner and "to" the north-east one',
            'world.areas[2] kingdom: 1001 tiles across; an area is at most 192',
        ]);
    });

    test('only the cast gets a home, one each, inside an area, where someone can stand', () => {
        const hall = { id: 'hall', description: 'The hall', from: { x: 2744, y: 3480 }, to: { x: 2775, y: 3519 } };
        const chapel = { role: 'seneschal', at: { x: 2749, y: 3496, level: 1 }, reason: 'he keeps the chapel' };
        const walls = { ...catalog, standable: (at: { x: number }) => at.x !== 2750 };
        const messages = validateWorld(
            {
                areas: [hall],
                homes: [
                    chapel,
                    { ...chapel, at: { x: 2750, y: 3496, level: 1 } },
                    { ...chapel, role: 'merlin' },
                    { ...chapel, role: 'thief', at: { x: 3200, y: 3200, level: 0 } },
                ],
            },
            new DynamicQuest(saga, beats),
            walls,
        ).map(finding => `${finding.where}: ${finding.message}`);
        expect(messages).toEqual([
            'world.homes[1] seneschal: this cast member already has a home',
            'world.homes[1] seneschal: nobody can stand at 2750,3496,1',
            'world.homes[2] merlin: merlin is not a cast role; only the cast can be moved',
            "world.homes[3] thief: a home must be inside one of the quest's areas",
        ]);
    });

    test('a world file that does not match the schema keeps the quest from loading', () => {
        const directory = mkdtempSync(join(tmpdir(), 'dq-badworld-'));
        writeFileSync(join(directory, 'saga.json'), JSON.stringify(saga));
        writeFileSync(join(directory, 'world.json'), JSON.stringify({ areas: [{ id: 'hall' }] }));
        const loaded = readQuestDirectory(directory);
        expect(loaded.quest).toBeNull();
        expect(loaded.problems[0]).toContain('world.json: areas.0.description');
    });
});

describe("the quest's own items", () => {
    const own = { id: 'cup', clone: 'rs:bucket', name: "Bedwyr's cup", examine: 'Plain, and very old.', as: 'the lost cup' };
    const withCup: Saga = { ...saga, items: [...saga.items, own] };
    const giveCup = beat({
        id: 'cup_found',
        entry: { on: { talk: 'thief' }, acts: [1] },
        effects: [{ give: 'cup' }],
    });

    test('are named by the quest: a local id stands for <quest id>/<id>, a plain item for its own key', () => {
        const quest = new DynamicQuest(withCup, [...beats, giveCup]);
        expect(quest.itemKey('cup')).toBe('dq:test_grail/cup');
        expect(quest.itemKey('shard')).toBe('rs:test_shard');
        expect(quest.itemDeclaration(own)).toEqual({
            key: 'dq:test_grail/cup',
            clone: 'rs:bucket',
            name: "Bedwyr's cup",
            examine: 'Plain, and very old.',
        });
        expect(validateQuest(quest, catalog).filter(finding => finding.severity === 'error')).toEqual([]);
    });

    test('may carry their own stats, in the shape the server merges over the clone, and nothing else', () => {
        const sword = {
            id: 'replica',
            clone: 'rs:steel_longsword',
            as: 'a replica',
            equipment: { offensive: { slash: 30 }, weapon: { style: 'slash_sword' } },
        };
        expect(OwnSagaItem.safeParse(sword).success).toBe(true);
        expect(OwnSagaItem.safeParse({ ...sword, equipment: { offensive: { luck: 3 } } }).success).toBe(false);
        expect(OwnSagaItem.safeParse({ ...sword, equipment: { slot: 'head' } }).success).toBe(false);
        const textured = OwnSagaItem.safeParse({ ...sword, textures: [[1, 2]] });
        expect(textured.success).toBe(false);
        expect(textured.error?.issues[0].message).toContain('no texture swap');
        expect(new DynamicQuest(saga, []).itemDeclaration(sword).equipment).toEqual(sword.equipment);
    });

    test('are counted only as themselves: the clone does not stand in for them', () => {
        const quest = new DynamicQuest(withCup, [...beats, giveCup]);
        const actor = fakeActor({ 'rs:bucket': 1 });
        expect(conditionHolds(quest, freshState(), actor, { hasItem: 'cup' })).toBe(false);
        applyEffects(quest, freshState(), actor, [{ give: 'cup' }]);
        expect(conditionHolds(quest, freshState(), actor, { hasItem: 'cup' })).toBe(true);
        expect(actor.itemAmount('rs:bucket')).toBe(1);
    });

    test('must be copies of something that exists, with one id each; a plain item is flagged', () => {
        const broken: Saga = { ...saga, items: [...saga.items, { ...own, clone: 'rs:nothing' }] };
        const errors = validateQuest(new DynamicQuest(broken, beats), catalog).filter(finding => finding.severity === 'error');
        expect(errors.map(finding => finding.message)).toContain('rs:nothing is not an item to clone');

        const twice = new DynamicQuest(withCup, [...beats, { ...giveCup, items: [{ ...own }] }]);
        expect(validateQuest(twice, catalog).map(finding => finding.message)).toContain(
            "cup is declared twice; a saga item's id names one item",
        );

        const warnings = validateQuest(new DynamicQuest(saga, beats), catalog).filter(finding => finding.severity === 'warning');
        expect(warnings.map(finding => finding.where)).toContain('items.shard');
    });

    test('a staged beat brings its items in for its own player, and for everyone when merged', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-items-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );
        const record = service.reached(
            'alice',
            { quest: saga.id, kind: 'option', beat: 'offer', option: 'horse' },
            { act: 1, flags: [], journal: [], played: ['offer', 'accepted'] },
            'waiting',
        );
        const answer: Beat = {
            id: 'horse_answer',
            entry: { after: { beat: 'offer', option: 'horse' } },
            lines: [{ who: 'npc', text: 'Take this coconut shell. It is the closest thing to a horse in Camelot.' }],
            effects: [{ give: 'coconut' }],
            items: [{ id: 'coconut', clone: 'rs:bucket', name: 'Coconut shell', as: 'half of the sound of a horse' }],
        };
        expect(service.stage(record.id, answer).errors).toEqual([]);
        expect(service.questFor('alice', saga.id).itemKey('coconut')).toBe('dq:test_grail/coconut');
        expect(service.questFor('bob', saga.id).sagaItem('coconut')).toBeUndefined();

        expect(service.merge(saga.id, 'alice', 'horse_answer')).toEqual([]);
        expect(service.questFor('bob', saga.id).sagaItem('coconut')).toBeDefined();
    });

    test('the keeper adds one to the saga, written to saga.json, and cannot take over one a beat brought in', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-items-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        const fromBeat = beat({
            id: 'gift',
            entry: { on: { talk: 'thief' }, acts: [2] },
            items: [{ id: 'ring', clone: 'rs:bucket', as: 'a ring' }],
        });
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, [...beats, fromBeat]), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );
        expect(service.setItem(saga.id, own)).toEqual([]);
        const written = JSON.parse(readFileSync(join(questDirectory, 'saga.json'), 'utf8')) as Saga;
        expect(written.items.map(item => item.id)).toEqual(['shard', 'cup']);
        expect(service.questFor('bob', saga.id).itemKey('cup')).toBe('dq:test_grail/cup');

        expect(service.setItem(saga.id, { ...own, name: 'A very old cup' })).toEqual([]);
        expect((JSON.parse(readFileSync(join(questDirectory, 'saga.json'), 'utf8')) as Saga).items).toHaveLength(2);
        expect(service.setItem(saga.id, { id: 'ring', clone: 'rs:bucket', as: 'mine now' })[0].message).toContain('brought in by a beat');
        expect(service.setItem(saga.id, { id: 'bad', clone: 'rs:nothing', as: 'x' })[0].message).toContain('not an item to clone');
    });
});

describe('quest cutscenes', () => {
    const arrival = QuestCutscene.parse({
        id: 'arrival',
        stage: { around: { x: 2758, y: 3500 } },
        player: { at: { x: 2758, y: 3497 } },
        actors: {
            bedwyr: { cast: 'seneschal', at: { x: 2758, y: 3505 } },
            guard: { npc: 'rs:test_knight', at: { x: 2760, y: 3505 } },
        },
        steps: [
            { at: 0, camera: { moveTo: { x: 2754, y: 3494, height: 600 }, lookAt: { x: 2758, y: 3502, height: 100 } } },
            { at: 1, actor: 'bedwyr', walk: [{ x: 2758, y: 3500 }], ticks: 5 },
            { at: 6, actor: 'bedwyr', say: 'You came.', anim: 855 },
            { at: 7, dialogue: [{ who: 'npc', actor: 'bedwyr', text: 'The shard. Did you find it?' }] },
        ],
    });
    const variant = (changes: object) => QuestCutscene.parse({ ...arrival, ...changes });
    const plays = beat({
        id: 'shown',
        entry: { on: { talk: 'seneschal' }, acts: [2] },
        effects: [{ setFlag: 'seen' }, { cutscene: 'arrival' }],
    });
    const errorsOf = (quest: DynamicQuest, against: QuestCatalog = catalog) =>
        validateQuest(quest, against)
            .filter(finding => finding.severity === 'error')
            .map(finding => `${finding.where}: ${finding.message}`);

    test('the keeper can add an item to a quest whose beats play cutscenes', () => {
        // dq_item once validated the quest without its cutscenes, so every beat that played one was refused
        const root = mkdtempSync(join(tmpdir(), 'dq-items-cutscenes-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, [...beats, plays], [], [arrival]), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );
        expect(service.setItem(saga.id, { id: 'cup', clone: 'rs:bucket', name: 'An old cup', as: 'the cup' })).toEqual([]);
    });

    test('load from cutscenes/<id>.json, and a file named otherwise is a problem', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-cutscene-'));
        mkdirSync(join(root, 'beats'));
        mkdirSync(join(root, 'cutscenes'));
        writeFileSync(join(root, 'saga.json'), JSON.stringify(saga));
        writeFileSync(join(root, 'beats', 'all.json'), JSON.stringify([...beats, plays]));
        writeFileSync(join(root, 'cutscenes', 'arrival.json'), JSON.stringify(arrival));

        const loaded = readQuestDirectory(root);
        expect(loaded.problems).toEqual([]);
        expect(loaded.quest?.cutscenes.map(cutscene => cutscene.id)).toEqual(['arrival']);
        // A cast member stands in as their NPC
        expect(loaded.quest?.cutscene('arrival')?.actors?.bedwyr.npc).toBe('rs:test_knight');

        writeFileSync(join(root, 'cutscenes', 'misnamed.json'), JSON.stringify({ ...arrival, id: 'other' }));
        expect(readQuestDirectory(root).problems.some(problem => problem.includes("misnamed.json: id: other is not the file's name"))).toBe(
            true,
        );
    });

    test('validate what they name, how they hang together, and how beats play them', () => {
        expect(errorsOf(new DynamicQuest(saga, [...beats, plays], [], [arrival]))).toEqual([]);

        const broken = variant({
            actors: {
                ...arrival.actors,
                nobody: { cast: 'jester', at: { x: 2756, y: 3505 } },
                stranger: { npc: 'rs:nobody', at: { x: 2757, y: 3505 } },
            },
        });
        expect(errorsOf(new DynamicQuest(saga, [...beats, plays], [], [broken]))).toEqual([
            'cutscenes.arrival.actors.nobody: jester is not a cast role',
            'cutscenes.arrival.actors.stranger: rs:nobody is not a configured NPC',
        ]);
        expect(
            errorsOf(
                new DynamicQuest(
                    saga,
                    [...beats, plays],
                    [],
                    [variant({ steps: [...arrival.steps, { at: 8, actor: 'ghost', say: 'Boo.' }] })],
                ),
            ),
        ).toEqual(['cutscenes.arrival.steps.4: ghost is not an actor on stage']);
        expect(
            errorsOf(
                new DynamicQuest(
                    saga,
                    [...beats, plays],
                    [],
                    [variant({ steps: [...arrival.steps, { at: 8, dialogue: [{ who: 'npc', npc: 'rs:nobody', text: 'From afar.' }] }] })],
                ),
            ),
        ).toEqual(['cutscenes.arrival.steps.4.dialogue.0.npc: rs:nobody is not a configured NPC']);

        const missing = beat({ id: 'missing', entry: { on: { talk: 'thief' }, acts: [2] }, effects: [{ cutscene: 'nowhere' }] });
        const withOptions = {
            ...plays,
            options: [
                { id: 'a', text: 'A.' },
                { id: 'b', text: 'B.', end: true as const },
            ],
        };
        const fightFirst = beat({
            id: 'fight_first',
            entry: { on: { talk: 'thief' }, acts: [1] },
            effects: [{ fight: true }, { cutscene: 'arrival' }],
        });
        expect(errorsOf(new DynamicQuest(saga, [...beats, missing, withOptions, fightFirst], [], [arrival]))).toEqual(
            expect.arrayContaining([
                "beat missing: nowhere is not one of the quest's cutscenes",
                'beat shown: a beat that plays a cutscene cannot offer options: the cutscene takes over the screen',
                'beat fight_first: a cutscene after a fight would play over it; put the cutscene first',
            ]),
        );
    });

    test('check ids and floor against the game when the catalog can', () => {
        const strict: QuestCatalog = {
            ...catalog,
            animationExists: id => id < 1000,
            graphicExists: id => id < 100,
            objectExists: id => id === 595,
            objectOn: () => false,
            standable: at => at.x !== 2758 || at.y !== 3500,
        };
        const odd = variant({
            steps: [
                ...arrival.steps,
                { at: 8, actor: 'guard', anim: 5000, gfx: { id: 300 } },
                { at: 9, object: { add: { id: 595, at: { x: 2756, y: 3499 } } } },
                { at: 10, object: { remove: { id: 595, at: { x: 2756, y: 3499 } } } },
                { at: 11, object: { remove: { id: 1519, at: { x: 2758, y: 3503 } } } },
                { at: 12, object: { add: { id: 7, at: { x: 2756, y: 3499 } } } },
            ],
        });
        expect(errorsOf(new DynamicQuest(saga, [...beats, plays], [], [odd]), strict)).toEqual([
            'cutscenes.arrival.steps.1.walk: 2758,3500 is not open floor',
            'cutscenes.arrival.steps.4.anim: animation 5000 is not in the cache',
            'cutscenes.arrival.steps.4.gfx: spot animation 300 is not in the cache',
            'cutscenes.arrival.steps.7.object: no object 1519 at 2758,3503,0',
            'cutscenes.arrival.steps.8.object: object 7 is not in the cache',
        ]);
    });

    test('a cutscene no beat plays is a warning', () => {
        const warnings = validateQuest(new DynamicQuest(saga, beats, [], [arrival]), catalog).filter(
            finding => finding.severity === 'warning',
        );
        expect(warnings.map(finding => `${finding.where}: ${finding.message}`)).toContain('cutscenes.arrival: no beat plays this cutscene');
    });

    test('play after what the beat remembers, and before the fight they introduce', async () => {
        const quest = new DynamicQuest(saga, [...beats, plays], [], [arrival]);
        const actor = fakeActor();
        const state = freshState();
        applyEffects(quest, state, actor, [{ cutscene: 'arrival' }, { fight: true }, { setFlag: 'seen' }]);
        expect(state.flags).toContain('seen');
        await Promise.resolve();
        expect(actor.played).toEqual(['arrival', 'fight']);
    });

    test('are staged for one player by a game master and merged by the keeper', () => {
        const root = mkdtempSync(join(tmpdir(), 'dq-cutscene-service-'));
        const questDirectory = join(root, 'quest');
        mkdirSync(join(questDirectory, 'beats'), { recursive: true });
        const service = new QuestService(
            [{ quest: new DynamicQuest(saga, beats), directory: questDirectory, world: emptyWorld() }],
            join(root, 'staging'),
            catalog,
        );

        expect(service.stageCutscene(saga.id, 'alice', { ...arrival, actors: { x: { cast: 'jester', at: { x: 1, y: 1 } } } }).done).toBe(
            false,
        );
        expect(service.stageCutscene(saga.id, 'alice', arrival)).toEqual({ done: true, cutscene: 'arrival', errors: [] });
        expect(service.questFor('alice', saga.id).cutscene('arrival')).toBeDefined();
        expect(service.questFor('bob', saga.id).cutscene('arrival')).toBeUndefined();
        expect(service.stagedCutsceneList().map(file => `${file.player}:${file.cutscene.id}`)).toEqual(['alice:arrival']);

        expect(service.mergeCutscene(saga.id, 'alice', 'arrival')).toEqual([]);
        expect(JSON.parse(readFileSync(join(questDirectory, 'cutscenes', 'arrival.json'), 'utf8')).id).toBe('arrival');
        expect(service.questFor('bob', saga.id).cutscene('arrival')).toBeDefined();
        expect(service.stagedCutsceneList()).toEqual([]);
        // A canon id is taken
        expect(service.stageCutscene(saga.id, 'bob', arrival).done).toBe(false);

        service.stageCutscene(saga.id, 'bob', { ...arrival, id: 'second' });
        service.rejectCutscene(saga.id, 'bob', 'second', 'too long');
        expect(service.questFor('bob', saga.id).cutscene('second')).toBeUndefined();
    });
});
