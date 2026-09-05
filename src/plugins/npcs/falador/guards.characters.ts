import type { Weighted } from '@engine/world/actor/ambient/behaviour';
import type { CharacterSheet, SoloBeat } from '@engine/world/actor/ambient/runner';
import { EMOTE, GUARD_TOPICS } from './guards.topics';

export const VETERAN = 'rs:guard:0';
export const RECRUIT = 'rs:guard:1';

/**
 * The night watch, on the world's clock.
 */
const AT_NIGHT = { hour: { from: 21, to: 5 } };

/**
 * How long an incident stays fresh enough to bring up, and to keep a guard wary of players.
 */
const INCIDENT_FRESH_TICKS = 300;
const CAUGHT_A_THIEF = { since: 'caught', ticks: INCIDENT_FRESH_TICKS };
const WAS_ROBBED = { since: 'robbed', ticks: INCIDENT_FRESH_TICKS };
const WAS_ATTACKED = { since: 'attacked', ticks: INCIDENT_FRESH_TICKS };
const SAW_A_THIEF = { since: 'sawThief', ticks: INCIDENT_FRESH_TICKS };

/**
 * What a guard has to say about it, whoever it hails. Told once per incident.
 */
const INCIDENT_TOPICS = [
    { to: 'thief', weight: 8, when: [CAUGHT_A_THIEF], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'robbed', weight: 8, when: [WAS_ROBBED], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'attacked', weight: 8, when: [WAS_ATTACKED], cooldown: INCIDENT_FRESH_TICKS },
    { to: 'sawThief', weight: 6, when: [SAW_A_THIEF], cooldown: INCIDENT_FRESH_TICKS },
];

/**
 * Wary of the next player who walks up, for a while after an incident.
 */
const WARY_EDGE = {
    to: 'noticeWary',
    weight: 12,
    when: [{ playersWithin: 2 }, { notSince: 'noticed', ticks: 30 }],
};

/**
 * Looking about, which any guard does.
 */

const lookAround: Weighted<SoloBeat[]> = {
    to: [
        { face: 'left', hold: 3 },
        { face: 'right', hold: 3 },
        { face: 'front', hold: 1 },
    ],
    weight: 4,
};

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
            wait: [8, 20],
            edges: [
                { ...WARY_EDGE, when: [...WARY_EDGE.when, CAUGHT_A_THIEF] },
                { ...WARY_EDGE, when: [...WARY_EDGE.when, WAS_ATTACKED] },
                { to: 'notice', weight: 6, when: [{ playersWithin: 2 }, { notSince: 'noticed', ticks: 30 }] },
                {
                    to: 'hailRecruit',
                    weight: 3,
                    when: [
                        { partnerWithin: 6, who: [RECRUIT] },
                        { notSince: 'chat', ticks: 60 },
                    ],
                },
                {
                    to: 'hailVeteran',
                    weight: 3,
                    when: [
                        { partnerWithin: 6, who: [VETERAN] },
                        { notSince: 'chat', ticks: 60 },
                    ],
                },
                { to: 'patrol', weight: 2, when: [{ notSince: 'patrol', ticks: 120 }] },
                { to: 'fidget', weight: 4 },
                { to: 'post', weight: 2 },
            ],
        },
        fidget: {
            kind: 'fidget',
            beats: [
                lookAround,
                { to: [{ animation: EMOTE.yawn, hold: 7 }], weight: 2, cooldown: 60 },
                { to: [{ animation: EMOTE.think, hold: 3 }], weight: 1 },
                { to: [{ animation: EMOTE.angry, hold: 3 }], weight: 2, when: [{ mood: { max: -0.3 } }] },
                { to: [{ animation: EMOTE.laugh, hold: 3 }], weight: 2, when: [{ mood: { min: 0.4 } }] },
                { to: [{ say: "Where's my purse?", animation: EMOTE.think, hold: 4 }], weight: 6, when: [WAS_ROBBED], cooldown: 100 },
            ],
            edges: [{ to: 'post', weight: 1 }],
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
            edges: [{ to: 'post', weight: 1 }],
        },
        notice: {
            kind: 'notice',
            within: 2,
            lines: ['Move along.', 'Afternoon.', 'Nothing to see here.', 'Keep the peace, citizen.', 'Mind the gate.'],
            chance: 0.6,
            hold: 3,
            again: 60,
            mark: 'noticed',
            edges: [{ to: 'post', weight: 1 }],
        },
        noticeWary: {
            kind: 'notice',
            within: 2,
            lines: ['Keep your hands where I can see them.', 'I remember you.', 'Not another step, friend.', 'Try it. Go on.'],
            chance: 0.9,
            hold: 4,
            again: 40,
            mark: 'noticed',
            edges: [{ to: 'post', weight: 1 }],
        },
        hailRecruit: {
            kind: 'hail',
            within: 6,
            who: [RECRUIT],
            topics: [
                ...INCIDENT_TOPICS,
                { to: 'thieves', weight: 2, cooldown: 300 },
                { to: 'orders', weight: 2, cooldown: 300 },
                { to: 'quiet', weight: 1, cooldown: 200 },
            ],
            mark: 'chat',
            edges: [{ to: 'post', weight: 1 }],
        },
        hailVeteran: {
            kind: 'hail',
            within: 6,
            who: [VETERAN],
            topics: [
                ...INCIDENT_TOPICS,
                { to: 'night', weight: 3, when: [AT_NIGHT], cooldown: 200 },
                { to: 'quiet', weight: 2, cooldown: 200 },
                { to: 'weather', weight: 2, cooldown: 300 },
                { to: 'food', weight: 2, cooldown: 300 },
            ],
            mark: 'chat',
            edges: [{ to: 'post', weight: 1 }],
        },
    },
    topics: GUARD_TOPICS,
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
            wait: [6, 16],
            edges: [
                { ...WARY_EDGE, when: [...WARY_EDGE.when, CAUGHT_A_THIEF] },
                { ...WARY_EDGE, when: [...WARY_EDGE.when, WAS_ATTACKED] },
                {
                    to: 'salute',
                    weight: 5,
                    when: [
                        { partnerWithin: 3, who: [VETERAN] },
                        { notSince: 'salute', ticks: 80 },
                    ],
                },
                { to: 'notice', weight: 6, when: [{ playersWithin: 2 }, { notSince: 'noticed', ticks: 30 }] },
                {
                    to: 'hailVeteran',
                    weight: 3,
                    when: [
                        { partnerWithin: 6, who: [VETERAN] },
                        { notSince: 'chat', ticks: 60 },
                    ],
                },
                { to: 'patrol', weight: 1, when: [{ notSince: 'patrol', ticks: 200 }] },
                { to: 'fidget', weight: 4 },
                { to: 'post', weight: 2 },
            ],
        },
        fidget: {
            kind: 'fidget',
            beats: [
                lookAround,
                { to: [{ animation: EMOTE.think, hold: 3 }], weight: 2 },
                { to: [{ animation: EMOTE.yawn, hold: 7 }], weight: 2, when: [AT_NIGHT], cooldown: 60 },
                { to: [{ animation: EMOTE.shrug, hold: 2 }], weight: 1 },
                { to: [{ animation: EMOTE.panic, hold: 3 }], weight: 2, when: [{ mood: { max: -0.3 } }] },
                {
                    to: [{ say: 'My purse! Where... oh no.', animation: EMOTE.panic, hold: 4 }],
                    weight: 6,
                    when: [WAS_ROBBED],
                    cooldown: 100,
                },
            ],
            edges: [{ to: 'post', weight: 1 }],
        },
        patrol: {
            kind: 'patrol',
            points: [
                { x: -2, y: 0 },
                { x: -2, y: -2 },
            ],
            pause: [2, 5],
            mark: 'patrol',
            edges: [{ to: 'post', weight: 1 }],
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
            chance: 0.7,
            hold: 3,
            again: 60,
            mark: 'noticed',
            edges: [{ to: 'post', weight: 1 }],
        },
        noticeWary: {
            kind: 'notice',
            within: 2,
            lines: ['Halt! I mean it this time.', "I'm watching you. Sir. Madam.", 'Not you again.'],
            chance: 0.9,
            hold: 4,
            again: 40,
            mark: 'noticed',
            edges: [{ to: 'post', weight: 1 }],
        },
        salute: {
            kind: 'salute',
            within: 3,
            who: [VETERAN],
            beat: { animation: EMOTE.salute, hold: 2 },
            mark: 'salute',
            edges: [{ to: 'post', weight: 1 }],
        },
        hailVeteran: {
            kind: 'hail',
            within: 6,
            who: [VETERAN],
            topics: [
                ...INCIDENT_TOPICS,
                { to: 'purpose', weight: 2, cooldown: 400 },
                { to: 'goblins', weight: 2, cooldown: 300 },
                { to: 'quiet', weight: 1, cooldown: 200 },
            ],
            mark: 'chat',
            edges: [{ to: 'post', weight: 1 }],
        },
    },
    topics: GUARD_TOPICS,
};

export const GUARD_SHEETS: Record<string, CharacterSheet> = {
    [VETERAN]: VETERAN_SHEET,
    [RECRUIT]: RECRUIT_SHEET,
};
