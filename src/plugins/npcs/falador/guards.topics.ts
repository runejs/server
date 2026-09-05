import type { DialogueGraph } from '@engine/world/actor/ambient/conversation';

/**
 * Emotes the guards use, as the 2006 client names them.
 */
export const EMOTE = {
    think: 857,
    angry: 859,
    cry: 860,
    laugh: 861,
    yawn: 2111,
    salute: 2112,
    shrug: 2113,
    panic: 2105,
} as const;

/**
 * What two guards say to each other. `a` is whoever hails, `b` the one hailed.
 */
export const GUARD_TOPICS: Record<string, DialogueGraph> = {
    quiet: {
        start: 'open',
        beats: {
            open: {
                speaker: 'a',
                say: 'Quiet today.',
                tags: ['quiet'],
                next: [
                    { to: 'tooQuiet', weight: 2 },
                    { to: 'giveItAnHour', weight: 2 },
                    { to: 'shrugOff', weight: 1 },
                ],
            },
            tooQuiet: {
                speaker: 'b',
                say: 'Too quiet.',
                next: [
                    { to: 'alwaysSayThat', weight: 2 },
                    { to: 'laughItOff', weight: 1 },
                ],
            },
            alwaysSayThat: { speaker: 'a', say: 'You always say that.', mood: { b: -0.2 }, next: [{ to: 'alwaysRight', weight: 1 }] },
            alwaysRight: { speaker: 'b', say: "And I'm always right.", next: [] },
            laughItOff: { speaker: 'a', animation: EMOTE.laugh, next: [] },
            giveItAnHour: { speaker: 'b', say: 'Give it an hour.', next: [{ to: 'enjoyTheHour', weight: 1 }] },
            enjoyTheHour: { speaker: 'a', say: "Then I'll enjoy the hour.", animation: EMOTE.yawn, hold: 7, next: [] },
            shrugOff: { speaker: 'b', animation: EMOTE.shrug, next: [{ to: 'suitYourself', weight: 1 }] },
            suitYourself: { speaker: 'a', say: 'Suit yourself.', face: 'away', next: [] },
        },
    },

    weather: {
        start: 'rain',
        beats: {
            rain: {
                speaker: 'a',
                say: 'Looks like rain.',
                next: [
                    { to: 'alwaysRain', weight: 2 },
                    { to: 'keepsThemIn', weight: 1 },
                    { to: 'knee', weight: 1 },
                ],
            },
            alwaysRain: { speaker: 'b', say: 'It always looks like rain.', next: [{ to: 'rainLaugh', weight: 1 }] },
            rainLaugh: { speaker: 'a', animation: EMOTE.laugh, next: [] },
            keepsThemIn: { speaker: 'b', say: 'Good. Keeps the beggars in.', next: [{ to: 'harsh', weight: 1 }] },
            harsh: { speaker: 'a', say: 'Harsh.', next: [{ to: 'harshShrug', weight: 1 }] },
            harshShrug: { speaker: 'b', animation: EMOTE.shrug, next: [] },
            knee: { speaker: 'b', say: 'My knee says so too.', next: [{ to: 'kneeRight', weight: 1 }] },
            kneeRight: { speaker: 'a', say: "Your knee's never wrong.", next: [] },
        },
    },

    food: {
        start: 'supper',
        beats: {
            supper: {
                speaker: 'a',
                say: "What's for supper?",
                next: [
                    { to: 'stew', weight: 3 },
                    { to: 'breadAndCheese', weight: 1 },
                ],
            },
            stew: { speaker: 'b', say: 'Stew.', tags: ['stew'], next: [{ to: 'again', weight: 1 }] },
            again: {
                speaker: 'a',
                say: 'Again?',
                animation: EMOTE.angry,
                mood: { a: -0.2 },
                next: [
                    { to: 'tillYouCook', weight: 2 },
                    { to: 'stewIsFine', weight: 2 },
                ],
            },
            tillYouCook: { speaker: 'b', say: 'Every day, till you cook.', next: [{ to: 'stewCry', weight: 1 }] },
            stewCry: { speaker: 'a', animation: EMOTE.cry, next: [] },
            stewIsFine: { speaker: 'b', say: 'The stew is fine.', next: [{ to: 'stewIsNotFine', weight: 1 }] },
            stewIsNotFine: { speaker: 'a', say: 'The stew is not fine.', next: [{ to: 'no', weight: 1 }] },
            no: { speaker: 'b', say: 'No.', next: [] },
            breadAndCheese: { speaker: 'b', say: 'Bread and cheese.', next: [{ to: 'luxury', weight: 1 }] },
            luxury: { speaker: 'a', say: 'Luxury.', mood: { a: 0.3 }, next: [] },
        },
    },

    night: {
        start: 'longNight',
        beats: {
            longNight: {
                speaker: 'a',
                say: 'Long night.',
                next: [
                    { to: 'theyAllAre', weight: 2 },
                    { to: 'dawn', weight: 1 },
                ],
            },
            theyAllAre: { speaker: 'b', say: 'They all are.', next: [{ to: 'nightYawn', weight: 1 }] },
            nightYawn: { speaker: 'a', animation: EMOTE.yawn, hold: 7, next: [{ to: 'dontStart', weight: 1 }] },
            dontStart: { speaker: 'b', say: "Don't you start.", next: [{ to: 'tooLate', weight: 1 }] },
            tooLate: { speaker: 'a', say: 'Too late.', next: [] },
            dawn: { speaker: 'b', say: "Dawn's not far.", next: [{ to: 'farEnough', weight: 1 }] },
            farEnough: { speaker: 'a', say: 'Far enough.', next: [] },
        },
    },

    thieves: {
        start: 'watchTheCrowd',
        beats: {
            watchTheCrowd: { speaker: 'a', say: 'Watch the market crowd.', next: [{ to: 'sir', weight: 1 }] },
            sir: { speaker: 'b', say: 'Sir?', next: [{ to: 'lightFingers', weight: 1 }] },
            lightFingers: {
                speaker: 'a',
                say: 'Light fingers. Every one of them.',
                next: [
                    { to: 'keepAnEyeOut', weight: 2 },
                    { to: 'wouldntDare', weight: 1 },
                ],
            },
            keepAnEyeOut: {
                speaker: 'b',
                say: "I'll keep an eye out, sir.",
                animation: EMOTE.salute,
                next: [{ to: 'bothEyes', weight: 1 }],
            },
            bothEyes: { speaker: 'a', say: 'Both eyes.', next: [] },
            wouldntDare: { speaker: 'b', say: "They wouldn't dare, sir.", next: [{ to: 'dareLaugh', weight: 1 }] },
            dareLaugh: { speaker: 'a', animation: EMOTE.laugh, next: [{ to: 'theyDare', weight: 1 }] },
            theyDare: { speaker: 'a', say: 'They dare.', mood: { b: -0.2 }, next: [] },
        },
    },

    orders: {
        start: 'standStraight',
        beats: {
            standStraight: { speaker: 'a', say: 'Stand straight.', next: [{ to: 'sirSalute', weight: 1 }] },
            sirSalute: { speaker: 'b', say: 'Sir.', animation: EMOTE.salute, next: [{ to: 'chinUp', weight: 1 }] },
            chinUp: { speaker: 'a', say: 'Chin up.', next: [{ to: 'sirAgain', weight: 1 }] },
            sirAgain: {
                speaker: 'b',
                say: 'Sir.',
                next: [
                    { to: 'better', weight: 2 },
                    { to: 'stillCrooked', weight: 1 },
                ],
            },
            better: { speaker: 'a', say: 'Better.', mood: { b: 0.2 }, next: [] },
            stillCrooked: { speaker: 'a', say: 'Still crooked.', mood: { b: -0.3 }, next: [{ to: 'crookedCry', weight: 1 }] },
            crookedCry: { speaker: 'b', animation: EMOTE.cry, next: [] },
        },
    },

    purpose: {
        start: 'whatIsOurPurpose',
        beats: {
            whatIsOurPurpose: { speaker: 'a', say: 'Sir, what is our purpose?', next: [{ to: 'toStandHere', weight: 1 }] },
            toStandHere: { speaker: 'b', say: 'To stand here.', next: [{ to: 'thatsAll', weight: 1 }] },
            thatsAll: {
                speaker: 'a',
                say: "That's all?",
                next: [
                    { to: 'thatsPlenty', weight: 2 },
                    { to: 'pickpocketed', weight: 1 },
                ],
            },
            thatsPlenty: { speaker: 'b', say: "Some days, that's plenty.", next: [{ to: 'purposeThink', weight: 1 }] },
            purposeThink: { speaker: 'a', animation: EMOTE.think, next: [] },
            pickpocketed: { speaker: 'b', say: 'And to get pickpocketed.', next: [{ to: 'oh', weight: 1 }] },
            oh: { speaker: 'a', say: 'Oh.', animation: EMOTE.panic, mood: { a: -0.3 }, next: [{ to: 'welcome', weight: 1 }] },
            welcome: { speaker: 'b', say: 'Welcome to the guard.', animation: EMOTE.shrug, next: [] },
        },
    },

    goblins: {
        start: 'goblinsOnTheRoad',
        beats: {
            goblinsOnTheRoad: { speaker: 'a', say: 'Goblins on the road again, sir.', next: [{ to: 'howMany', weight: 1 }] },
            howMany: { speaker: 'b', say: 'How many?', next: [{ to: 'twoMaybeThree', weight: 1 }] },
            twoMaybeThree: {
                speaker: 'a',
                say: 'Two. Maybe three.',
                next: [
                    { to: 'roadIsFine', weight: 2 },
                    { to: 'takeNed', weight: 1 },
                ],
            },
            roadIsFine: { speaker: 'b', say: 'Then the road is fine.', next: [{ to: 'hadASpear', weight: 1 }] },
            hadASpear: { speaker: 'a', say: 'They had a spear.', next: [{ to: 'roadHasASpear', weight: 1 }] },
            roadHasASpear: { speaker: 'b', say: 'Then the road has a spear.', next: [{ to: 'spearLaugh', weight: 1 }] },
            spearLaugh: { speaker: 'a', animation: EMOTE.laugh, mood: { a: 0.2 }, next: [] },
            takeNed: { speaker: 'b', say: 'Take Ned and have a look.', next: [{ to: 'nedsAsleep', weight: 1 }] },
            nedsAsleep: { speaker: 'a', say: "Ned's asleep, sir.", next: [{ to: 'lookAlone', weight: 1 }] },
            lookAlone: { speaker: 'b', say: 'Then have a look alone.', next: [{ to: 'gulp', weight: 1 }] },
            gulp: { speaker: 'a', animation: EMOTE.panic, mood: { a: -0.3 }, next: [] },
        },
    },
};
