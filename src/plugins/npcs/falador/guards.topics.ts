import type { DialogueGraph } from '@engine/world/actor/ambient/conversation';

/**
 * Emotes the guards use, as the 2006 client names them.
 */
export const EMOTE = {
    yes: 855,
    think: 857,
    bow: 858,
    angry: 859,
    cry: 860,
    laugh: 861,
    cheer: 862,
    wave: 863,
    clap: 865,
    dance: 866,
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

    /**
     * After a hand was caught in the hailer's pocket (the `caught` mark).
     */
    thief: {
        start: 'hadAHand',
        beats: {
            hadAHand: {
                speaker: 'a',
                say: 'Had a hand in my pocket just now.',
                animation: EMOTE.angry,
                next: [
                    { to: 'getAnything', weight: 2 },
                    { to: 'whichOne', weight: 1 },
                ],
            },
            getAnything: { speaker: 'b', say: 'Get anything?', next: [{ to: 'notACoin', weight: 1 }] },
            notACoin: {
                speaker: 'a',
                say: 'Not a coin.',
                mood: { a: -0.2 },
                next: [
                    { to: 'neverLearn', weight: 2 },
                    { to: 'toldYou', weight: 1 },
                ],
            },
            neverLearn: { speaker: 'b', say: 'They never learn.', animation: EMOTE.shrug, next: [] },
            toldYou: { speaker: 'b', say: 'Light fingers. Told you.', next: [{ to: 'toldYouGlare', weight: 1 }] },
            toldYouGlare: { speaker: 'a', animation: EMOTE.angry, next: [] },
            whichOne: { speaker: 'b', say: 'Which one?', next: [{ to: 'theOneInAHurry', weight: 1 }] },
            theOneInAHurry: { speaker: 'a', say: 'The one in a hurry.', next: [{ to: 'theyAllAre', weight: 1 }] },
            theyAllAre: { speaker: 'b', say: 'They all are, after.', animation: EMOTE.laugh, next: [] },
        },
    },

    /**
     * After the hailer found its purse gone (the `robbed` mark).
     */
    robbed: {
        start: 'purseIsLight',
        beats: {
            purseIsLight: {
                speaker: 'a',
                say: 'My purse is light.',
                next: [
                    { to: 'stewIsCheap', weight: 2 },
                    { to: 'lightFingersAgain', weight: 1 },
                ],
            },
            stewIsCheap: { speaker: 'b', say: "Stew's cheap.", next: [{ to: 'notThatLight', weight: 1 }] },
            notThatLight: { speaker: 'a', say: 'Not that cheap.', animation: EMOTE.cry, mood: { a: -0.3 }, next: [] },
            lightFingersAgain: { speaker: 'b', say: 'Light fingers. Every one of them.', next: [{ to: 'robbedNod', weight: 1 }] },
            robbedNod: { speaker: 'a', say: 'So you keep saying.', next: [] },
        },
    },

    /**
     * After someone swung at the hailer (the `attacked` mark).
     */
    attacked: {
        start: 'someoneSwung',
        beats: {
            someoneSwung: { speaker: 'a', say: 'Someone swung at me.', next: [{ to: 'swungAtYou', weight: 1 }] },
            swungAtYou: { speaker: 'b', say: 'Swung? At you?', next: [{ to: 'missed', weight: 1 }] },
            missed: {
                speaker: 'a',
                say: 'Missed.',
                next: [
                    { to: 'missedLaugh', weight: 2 },
                    { to: 'reportIt', weight: 1 },
                ],
            },
            missedLaugh: { speaker: 'b', animation: EMOTE.laugh, next: [{ to: 'notFunny', weight: 1 }] },
            notFunny: { speaker: 'a', say: "It's not funny.", animation: EMOTE.angry, mood: { a: -0.2 }, next: [] },
            reportIt: { speaker: 'b', say: 'Report it.', next: [{ to: 'toWhom', weight: 1 }] },
            toWhom: { speaker: 'a', say: 'To whom?', next: [{ to: 'fair', weight: 1 }] },
            fair: { speaker: 'b', say: 'Fair.', animation: EMOTE.shrug, next: [] },
        },
    },

    /**
     * After the hailer watched the other guard deal with a thief (the `sawThief` mark).
     */
    sawThief: {
        start: 'sawThat',
        beats: {
            sawThat: { speaker: 'a', say: 'Saw that, did you?', next: [{ to: 'sawWhat', weight: 1 }] },
            sawWhat: {
                speaker: 'b',
                say: 'Saw what?',
                next: [
                    { to: 'theHand', weight: 2 },
                    { to: 'nothing', weight: 1 },
                ],
            },
            theHand: { speaker: 'a', say: 'The hand. In your pocket.', next: [{ to: 'oh', weight: 1 }] },
            oh: { speaker: 'b', say: 'Oh. That.', animation: EMOTE.shrug, next: [] },
            nothing: { speaker: 'a', say: 'Nothing. Forget it.', face: 'away', next: [] },
        },
    },

    /*
     * Stories, told a chapter at a time. Each chapter's last beat marks it, and the next chapter is offered only
     * after the mark, and only some minutes later, so the story unfolds for whoever keeps watching.
     */

    /** Ned, who is never seen and always asleep. */
    ned1: {
        start: 'seenNed',
        beats: {
            seenNed: { speaker: 'a', say: 'Seen Ned?', next: [{ to: 'asleep', weight: 1 }] },
            asleep: { speaker: 'b', say: 'Asleep.', next: [{ to: 'again', weight: 1 }] },
            again: { speaker: 'a', say: 'Again.', animation: EMOTE.shrug, next: [{ to: 'restingHisEyes', weight: 1 }] },
            restingHisEyes: { speaker: 'b', say: "He says he's resting his eyes.", mark: 'ned1', next: [] },
        },
    },
    ned2: {
        start: 'stillResting',
        beats: {
            stillResting: { speaker: 'a', say: "Ned's eyes are still resting.", next: [{ to: 'sinceTuesday', weight: 1 }] },
            sinceTuesday: { speaker: 'b', say: 'Since Tuesday.', next: [{ to: 'nedThink', weight: 1 }] },
            nedThink: { speaker: 'a', animation: EMOTE.think, next: [{ to: 'putANote', weight: 1 }] },
            putANote: { speaker: 'b', say: 'I put a note on him.', mark: 'ned2', next: [] },
        },
    },
    ned3: {
        start: 'noteIsGone',
        beats: {
            noteIsGone: { speaker: 'a', say: "The note's gone.", next: [{ to: 'nedStillThere', weight: 1 }] },
            nedStillThere: { speaker: 'b', say: "Ned's still there.", next: [{ to: 'whoTookTheNote', weight: 1 }] },
            whoTookTheNote: {
                speaker: 'a',
                say: 'So who took the note?',
                next: [
                    { to: 'noteShrug', weight: 1 },
                    { to: 'theThieves', weight: 1 },
                ],
            },
            noteShrug: { speaker: 'b', animation: EMOTE.shrug, mark: 'ned3', next: [] },
            theThieves: { speaker: 'b', say: 'The thieves.', next: [{ to: 'thievesLaugh', weight: 1 }] },
            thievesLaugh: { speaker: 'a', animation: EMOTE.laugh, mark: 'ned3', next: [] },
        },
    },
    ned4: {
        start: 'nedWokeUp',
        beats: {
            nedWokeUp: { speaker: 'a', say: 'Ned woke up.', next: [{ to: 'nedDidWhat', weight: 1 }] },
            nedDidWhat: { speaker: 'b', say: 'Ned did what?', animation: EMOTE.panic, next: [{ to: 'askedTheYear', weight: 1 }] },
            askedTheYear: { speaker: 'a', say: 'Asked what year it was.', next: [{ to: 'whatDidYouTellHim', weight: 1 }] },
            whatDidYouTellHim: { speaker: 'b', say: 'What did you tell him?', next: [{ to: 'theTruth', weight: 1 }] },
            theTruth: { speaker: 'a', say: 'The truth. He went back to sleep.', mark: 'ned4', next: [] },
        },
    },

    /** The captain's inspection, which is always Friday. Told by a veteran to the recruit. */
    inspection1: {
        start: 'inspectingFriday',
        beats: {
            inspectingFriday: { speaker: 'a', say: "Captain's inspecting Friday.", next: [{ to: 'whichFriday', weight: 1 }] },
            whichFriday: { speaker: 'b', say: 'Sir! Which Friday?', animation: EMOTE.salute, next: [{ to: 'aFriday', weight: 1 }] },
            aFriday: { speaker: 'a', say: 'A Friday.', mark: 'inspection1', next: [] },
        },
    },
    inspection2: {
        start: 'polishedYourBoots',
        beats: {
            polishedYourBoots: { speaker: 'a', say: 'Polished your boots?', next: [{ to: 'twice', weight: 1 }] },
            twice: { speaker: 'b', say: 'Twice, sir.', next: [{ to: 'polishThemAgain', weight: 1 }] },
            polishThemAgain: { speaker: 'a', say: 'Polish them again.', mood: { b: -0.1 }, mark: 'inspection2', next: [] },
        },
    },
    inspection3: {
        start: 'postponed',
        beats: {
            postponed: { speaker: 'a', say: "Inspection's postponed.", next: [{ to: 'untilWhen', weight: 1 }] },
            untilWhen: { speaker: 'b', say: 'Until when, sir?', next: [{ to: 'friday', weight: 1 }] },
            friday: {
                speaker: 'a',
                say: 'Friday.',
                mark: 'inspection3',
                next: [
                    { to: 'fridayCry', weight: 1 },
                    { to: 'fridayThink', weight: 1 },
                ],
            },
            fridayCry: { speaker: 'b', animation: EMOTE.cry, next: [] },
            fridayThink: { speaker: 'b', animation: EMOTE.think, hold: 6, next: [] },
        },
    },
    inspection4: {
        start: 'wasThereEver',
        beats: {
            wasThereEver: { speaker: 'b', say: 'Sir, was there ever an inspection?', next: [{ to: 'longPause', weight: 1 }] },
            longPause: { speaker: 'a', face: 'away', hold: 8, next: [{ to: 'no', weight: 1 }] },
            no: { speaker: 'a', say: 'No.', next: [{ to: 'ohInspection', weight: 1 }] },
            ohInspection: { speaker: 'b', say: 'Oh.', next: [{ to: 'bootsLookGood', weight: 1 }] },
            bootsLookGood: { speaker: 'a', say: 'Boots look good, though.', mood: { b: 0.3 }, mark: 'inspection4', next: [] },
        },
    },

    /** A bet about the road. */
    bet1: {
        start: 'betAStew',
        beats: {
            betAStew: { speaker: 'a', say: 'Bet you a stew nobody passes before noon.', next: [{ to: 'done', weight: 1 }] },
            done: { speaker: 'b', say: 'Done.', mark: 'bet1', next: [] },
        },
    },
    bet2: {
        start: 'someonePassed',
        beats: {
            someonePassed: { speaker: 'a', say: 'Someone passed.', next: [{ to: 'wasItNoon', weight: 1 }] },
            wasItNoon: { speaker: 'b', say: 'Was it noon?', next: [{ to: 'nearEnough', weight: 1 }] },
            nearEnough: { speaker: 'a', say: 'Near enough.', next: [{ to: 'notNearEnough', weight: 1 }] },
            notNearEnough: { speaker: 'b', say: 'Not near enough.', animation: EMOTE.angry, mark: 'bet2', next: [] },
        },
    },
};
