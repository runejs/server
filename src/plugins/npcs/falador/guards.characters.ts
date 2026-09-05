import type { Condition, Weighted } from '@engine/world/actor/ambient/behaviour';
import type { CharacterSheet, SoloBeat, State } from '@engine/world/actor/ambient/runner';
import { EMOTE, GUARD_TOPICS } from './guards.topics';

export const VETERAN = 'rs:guard:0';
export const RECRUIT = 'rs:guard:1';

/*
 * Pacing. Background characters mostly stand there. A stand at the post runs half a minute to a minute and a
 * half, most of them end in nothing or a silent look about, a conversation comes along a few times an hour, and a
 * story moves on a chapter every ten minutes or so. A player walking up is noticed at once, since that is what a
 * guard is for; the more often the same player is noticed, the more the guard has to say about it.
 */
const POST_WAIT: [number, number] = [50, 150];
const RECRUIT_POST_WAIT: [number, number] = [40, 120];
const CHAT_EVERY_TICKS = 500;
const CHAPTER_EVERY_TICKS = 1000;
const PATROL_EVERY_TICKS = 600;
const SALUTE_EVERY_TICKS = 300;
const NOTICE_AGAIN_TICKS = 100;
const RARELY_TICKS = 400;
const ODDITY_TICKS = 1500;

/**
 * The night watch, and the ends of the day, on the world's clock.
 */
const AT_NIGHT: Condition = { hour: { from: 21, to: 5 } };
const AT_DAWN: Condition = { hour: { from: 5, to: 7 } };
const AT_NOON: Condition = { hour: { from: 12, to: 13 } };
const AT_DUSK: Condition = { hour: { from: 17, to: 19 } };

/**
 * How long an incident stays fresh enough to bring up, and to keep a guard wary of players.
 */
const INCIDENT_FRESH_TICKS = 600;
const CAUGHT_A_THIEF: Condition = { since: 'caught', ticks: INCIDENT_FRESH_TICKS };
const WAS_ROBBED: Condition = { since: 'robbed', ticks: INCIDENT_FRESH_TICKS };
const WAS_ATTACKED: Condition = { since: 'attacked', ticks: INCIDENT_FRESH_TICKS };
const SAW_A_THIEF: Condition = { since: 'sawThief', ticks: INCIDENT_FRESH_TICKS };

/**
 * What a guard has to say about an incident, whoever it hails. Told once per incident.
 */
const INCIDENT_TOPICS: Weighted<string>[] = [
    { to: 'thief', weight: 8, when: [CAUGHT_A_THIEF], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'robbed', weight: 8, when: [WAS_ROBBED], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'attacked', weight: 8, when: [WAS_ATTACKED], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'sawThief', weight: 6, when: [SAW_A_THIEF], cooldown: INCIDENT_FRESH_TICKS },
];

/**
 * The next chapter of a story: only after the last, and only once that has had time to settle.
 */
const chapter = (topic: string, previous: string | null, last: string): Weighted<string> => ({
    to: topic,
    weight: 3,
    when: previous ? [{ after: previous }, { before: last }, { notSince: previous, ticks: CHAPTER_EVERY_TICKS }] : [{ before: last }],
    cooldown: CHAPTER_EVERY_TICKS,
});

/**
 * Ned's story is anyone's; the inspection is the veteran's to tell the recruit; the bet is between veterans.
 */
const NED_STORY = [
    chapter('ned1', null, 'ned1'),
    chapter('ned2', 'ned1', 'ned2'),
    chapter('ned3', 'ned2', 'ned3'),
    chapter('ned4', 'ned3', 'ned4'),
];
const INSPECTION_STORY = [
    chapter('inspection1', null, 'inspection1'),
    chapter('inspection2', 'inspection1', 'inspection2'),
    chapter('inspection3', 'inspection2', 'inspection3'),
];
const INSPECTION_LAST_WORD = chapter('inspection4', 'inspection3', 'inspection4');
const BET_STORY = [chapter('bet1', null, 'bet1'), chapter('bet2', 'bet1', 'bet2')];

/**
 * Wary of the next player who walks up, for a while after an incident.
 */
const WARY_WHEN: Condition[] = [{ playersWithin: 2 }, { notSince: 'noticed', ticks: NOTICE_AGAIN_TICKS }];
const wary = (incident: Condition): Weighted<string> => ({ to: 'noticeWary', weight: 12, when: [...WARY_WHEN, incident] });

const lookAround: Weighted<SoloBeat[]> = {
    to: [
        { face: 'left', hold: 3 },
        { face: 'right', hold: 3 },
        { face: 'front', hold: 1 },
    ],
    weight: 8,
};

const noticeEdge = (): Weighted<string> => ({
    to: 'notice',
    weight: 6,
    when: [{ playersWithin: 2 }, { notSince: 'noticed', ticks: NOTICE_AGAIN_TICKS }],
});

const hailEdge = (state: string, who: string): Weighted<string> => ({
    to: state,
    weight: 2,
    when: [
        { partnerWithin: 6, who: [who] },
        { notSince: 'chat', ticks: CHAT_EVERY_TICKS },
    ],
});

const backToPost: State['edges'] = [{ to: 'post', weight: 1 }];

/**
 * The veteran: older, tired, has seen it all, keeps the recruit in line.
 */
export const VETERAN_SHEET: CharacterSheet = {
    start: 'post',
    moodDrift: 0.2,
    breakOff: ['Later.', 'Duty calls.', 'Hold that thought.'],
    states: {
        post: {
            kind: 'post',
            wait: POST_WAIT,
            edges: [
                wary(CAUGHT_A_THIEF),
                wary(WAS_ATTACKED),
                noticeEdge(),
                hailEdge('hailRecruit', RECRUIT),
                hailEdge('hailVeteran', VETERAN),
                { to: 'patrol', weight: 1, when: [{ notSince: 'patrol', ticks: PATROL_EVERY_TICKS }] },
                { to: 'fidget', weight: 6 },
                { to: 'post', weight: 5 },
            ],
        },
        fidget: {
            kind: 'fidget',
            beats: [
                lookAround,
                { to: [{ animation: EMOTE.yawn, hold: 7 }], weight: 1, cooldown: RARELY_TICKS },
                { to: [{ animation: EMOTE.think, hold: 3 }], weight: 1, cooldown: RARELY_TICKS },
                { to: [{ animation: EMOTE.angry, hold: 3 }], weight: 2, when: [{ mood: { max: -0.3 } }] },
                { to: [{ animation: EMOTE.laugh, hold: 3 }], weight: 2, when: [{ mood: { min: 0.4 } }] },
                {
                    to: [{ say: "Where's my purse?", animation: EMOTE.think, hold: 4 }],
                    weight: 6,
                    when: [WAS_ROBBED],
                    cooldown: RARELY_TICKS,
                },
                { to: [{ say: "Shift's nearly over.", hold: 3 }], weight: 3, when: [AT_DAWN], cooldown: RARELY_TICKS },
                { to: [{ say: 'Lunch.', hold: 3 }], weight: 3, when: [AT_NOON], cooldown: RARELY_TICKS },
                // Said to nobody, once in a long while
                {
                    to: [
                        { say: 'Twenty years.', face: 'left', hold: 4 },
                        { face: 'front', hold: 1 },
                    ],
                    weight: 1,
                    cooldown: ODDITY_TICKS,
                },
                {
                    to: [
                        { say: "Should've been a baker.", face: 'back', hold: 4 },
                        { face: 'front', hold: 1 },
                    ],
                    weight: 1,
                    cooldown: ODDITY_TICKS,
                },
            ],
            edges: backToPost,
        },
        patrol: {
            kind: 'patrol',
            points: [
                { x: 0, y: -2 },
                { x: 2, y: -2 },
                { x: 2, y: 0 },
            ],
            pause: [3, 6],
            mark: 'patrol',
            edges: backToPost,
        },
        notice: {
            kind: 'notice',
            within: 2,
            lines: ['Move along.', 'Afternoon.', 'Nothing to see here.', 'Keep the peace, citizen.', 'Mind the gate.'],
            familiar: [
                { after: 3, lines: ['You again.', 'Back, are you?', 'Still here.'] },
                { after: 6, lines: ['We should charge you rent.', 'You want a uniform, get in line.', "Don't you have somewhere to be?"] },
                { after: 12, lines: ['Morning. Or whatever it is.', 'The usual spot is free.', "I've stopped counting."] },
            ],
            chance: 0.5,
            hold: 3,
            again: NOTICE_AGAIN_TICKS,
            mark: 'noticed',
            edges: backToPost,
        },
        noticeWary: {
            kind: 'notice',
            within: 2,
            lines: ['Keep your hands where I can see them.', 'I remember you.', 'Not another step, friend.', 'Try it. Go on.'],
            chance: 0.9,
            hold: 4,
            again: NOTICE_AGAIN_TICKS,
            mark: 'noticed',
            edges: backToPost,
        },
        hailRecruit: {
            kind: 'hail',
            within: 6,
            who: [RECRUIT],
            topics: [
                ...INCIDENT_TOPICS,
                ...INSPECTION_STORY,
                ...NED_STORY,
                { to: 'thieves', weight: 2, cooldown: 1200 },
                { to: 'orders', weight: 2, cooldown: 1200 },
                { to: 'quiet', weight: 1, cooldown: 900 },
            ],
            mark: 'chat',
            edges: backToPost,
        },
        hailVeteran: {
            kind: 'hail',
            within: 6,
            who: [VETERAN],
            topics: [
                ...INCIDENT_TOPICS,
                ...NED_STORY,
                ...BET_STORY,
                { to: 'night', weight: 3, when: [AT_NIGHT], cooldown: 900 },
                { to: 'quiet', weight: 2, cooldown: 900 },
                { to: 'weather', weight: 2, cooldown: 1200 },
                { to: 'food', weight: 2, cooldown: 1200 },
            ],
            mark: 'chat',
            edges: backToPost,
        },
    },
    topics: GUARD_TOPICS,
    reactions: {
        [EMOTE.wave]: [
            { to: [], weight: 3 },
            { to: [{ animation: EMOTE.yes, hold: 3 }], weight: 1 },
        ],
        [EMOTE.salute]: [{ to: [{ animation: EMOTE.yes, hold: 3 }], weight: 1 }],
        [EMOTE.dance]: [{ to: [{ say: 'Not on my watch.', animation: EMOTE.angry, hold: 4 }], weight: 1 }],
        [EMOTE.cheer]: [{ to: [{ animation: EMOTE.shrug, hold: 2 }], weight: 1 }],
        [EMOTE.bow]: [
            { to: [], weight: 2 },
            { to: [{ say: 'Get up.', hold: 3 }], weight: 1 },
        ],
    },
};

/**
 * The recruit: keen, easily worried, salutes whenever a veteran is near.
 */
export const RECRUIT_SHEET: CharacterSheet = {
    start: 'post',
    moodDrift: 0.2,
    breakOff: ['Oh! Sorry, sir.', 'Later!', 'Right. Yes. Duty.'],
    states: {
        post: {
            kind: 'post',
            wait: RECRUIT_POST_WAIT,
            edges: [
                wary(CAUGHT_A_THIEF),
                wary(WAS_ATTACKED),
                {
                    to: 'salute',
                    weight: 3,
                    when: [
                        { partnerWithin: 3, who: [VETERAN] },
                        { notSince: 'salute', ticks: SALUTE_EVERY_TICKS },
                    ],
                },
                noticeEdge(),
                hailEdge('hailVeteran', VETERAN),
                { to: 'patrol', weight: 1, when: [{ notSince: 'patrol', ticks: PATROL_EVERY_TICKS }] },
                { to: 'fidget', weight: 6 },
                { to: 'post', weight: 5 },
            ],
        },
        fidget: {
            kind: 'fidget',
            beats: [
                lookAround,
                { to: [{ animation: EMOTE.think, hold: 3 }], weight: 1, cooldown: RARELY_TICKS },
                { to: [{ animation: EMOTE.yawn, hold: 7 }], weight: 2, when: [AT_NIGHT], cooldown: RARELY_TICKS },
                { to: [{ animation: EMOTE.shrug, hold: 2 }], weight: 1, cooldown: RARELY_TICKS },
                { to: [{ animation: EMOTE.panic, hold: 3 }], weight: 2, when: [{ mood: { max: -0.3 } }] },
                {
                    to: [{ say: 'My purse! Where... oh no.', animation: EMOTE.panic, hold: 4 }],
                    weight: 6,
                    when: [WAS_ROBBED],
                    cooldown: RARELY_TICKS,
                },
                { to: [{ say: 'Getting dark, sir.', hold: 3 }], weight: 3, when: [AT_DUSK], cooldown: RARELY_TICKS },
                // Practising, when nobody is looking
                {
                    to: [
                        { animation: EMOTE.salute, hold: 2 },
                        { animation: EMOTE.salute, hold: 2 },
                        { face: 'left', hold: 2 },
                        { face: 'front', hold: 1 },
                    ],
                    weight: 1,
                    when: [{ noPlayersWithin: 4 }],
                    cooldown: ODDITY_TICKS,
                },
                {
                    to: [
                        { say: 'Hm hm hmm.', hold: 3 },
                        { say: 'Hm hmm.', hold: 3 },
                    ],
                    weight: 1,
                    when: [{ noPlayersWithin: 4 }],
                    cooldown: ODDITY_TICKS,
                },
            ],
            edges: backToPost,
        },
        patrol: {
            kind: 'patrol',
            points: [
                { x: -2, y: 0 },
                { x: -2, y: -2 },
            ],
            pause: [2, 5],
            mark: 'patrol',
            edges: backToPost,
        },
        notice: {
            kind: 'notice',
            within: 2,
            lines: [
                'Oh! Hello.',
                'Halt! ...Sorry. Carry on.',
                'Have you seen the captain?',
                'Nice day for it.',
                'Are you a thief? No? Good.',
            ],
            familiar: [
                { after: 3, lines: ["Oh, it's you.", 'Hello again!', 'Back so soon?'] },
                { after: 6, lines: ['Are we friends now?', "I've named you. In my head.", 'The veteran says not to talk to you.'] },
                { after: 12, lines: ['Same time tomorrow?', "You're the only one who visits.", 'Do you want to hear about Ned?'] },
            ],
            chance: 0.6,
            hold: 3,
            again: NOTICE_AGAIN_TICKS,
            mark: 'noticed',
            edges: backToPost,
        },
        noticeWary: {
            kind: 'notice',
            within: 2,
            lines: ['Halt! I mean it this time.', "I'm watching you. Sir. Madam.", 'Not you again.'],
            chance: 0.9,
            hold: 4,
            again: NOTICE_AGAIN_TICKS,
            mark: 'noticed',
            edges: backToPost,
        },
        salute: {
            kind: 'salute',
            within: 3,
            who: [VETERAN],
            beat: { animation: EMOTE.salute, hold: 2 },
            mark: 'salute',
            edges: backToPost,
        },
        hailVeteran: {
            kind: 'hail',
            within: 6,
            who: [VETERAN],
            topics: [
                ...INCIDENT_TOPICS,
                INSPECTION_LAST_WORD,
                ...NED_STORY,
                { to: 'purpose', weight: 2, cooldown: 1500 },
                { to: 'goblins', weight: 2, cooldown: 1200 },
                { to: 'quiet', weight: 1, cooldown: 900 },
            ],
            mark: 'chat',
            edges: backToPost,
        },
    },
    topics: GUARD_TOPICS,
    reactions: {
        [EMOTE.wave]: [
            { to: [{ animation: EMOTE.wave, hold: 3 }], weight: 3 },
            { to: [{ say: 'Hello!', animation: EMOTE.wave, hold: 3 }], weight: 1 },
        ],
        [EMOTE.bow]: [{ to: [{ say: 'Oh! Um.', animation: EMOTE.bow, hold: 3 }], weight: 1 }],
        [EMOTE.dance]: [
            { to: [{ animation: EMOTE.clap, hold: 4 }], weight: 2 },
            { to: [{ say: "Sir's not looking. Go on.", hold: 3 }], weight: 1 },
        ],
        [EMOTE.salute]: [{ to: [{ say: 'Sir!', animation: EMOTE.salute, hold: 2 }], weight: 1 }],
        [EMOTE.laugh]: [{ to: [{ animation: EMOTE.laugh, hold: 3 }], weight: 1 }],
        [EMOTE.cheer]: [{ to: [{ animation: EMOTE.cheer, hold: 4 }], weight: 1 }],
    },
};

export const GUARD_SHEETS: Record<string, CharacterSheet> = {
    [VETERAN]: VETERAN_SHEET,
    [RECRUIT]: RECRUIT_SHEET,
};
