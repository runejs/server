import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Item, QUEST_ID, Stage, stageOf } from './stages';

/** What Trufitus knows of Rashiliyia and of Ah Za Rhoon, until somebody goes to look for it: trufitus.rs2, as both games still have it. */

/** Whoever looks for the temple leaves Mosol's belt with him. */
const begins = (player: Player): void => {
    if (stageOf(player) === Stage.notStarted) {
        player.removeFirstItem(Item.belt);
        player.setQuestProgress(QUEST_ID, Stage.started);
    }
};

/** To whoever carries Mosol's belt, once he has no news of his own. */
export const hasSeriousNews = (): DialogueTree => [
    player => [Mood.neutral, `Greetings.`],
    trufitus => [Mood.neutral, `Greetings Bwana!\nYou look like you have some serious news.`],
    player => [Mood.neutral, `Well, I think I may have. I have just spoken to Mosol Rei and he says that Rashiliyia has returned...`],
    trufitus => [Mood.neutral, `Oh dear, it is more serious than I have imagined.`],
    options => [
        `What do you know about Rashiliyia?`,
        [leadTo(rashiliyia)],
        `What do you know about Mosol Rei?`,
        [leadTo(aboutMosol)],
        `Mosol gave me something to show you.`,
        [leadTo(showsBelt)],
    ],
];

export const rashiliyia = (): DialogueTree => [
    player => [Mood.neutral, `What do you know about Rashiliyia?`],
    trufitus => [
        Mood.neutral,
        `Hmmm, it's been a long time since I heard that name. Rashiliyia is the Queen of the Undead. And a more fearsome enemy you will be unlikely to find.`,
    ],
    trufitus => [
        Mood.neutral,
        `I fear that you bring me news that she has returned to plague us once again? Alas I know of no weakness that she has.`,
    ],
    options => [
        `So there is nothing we can do?`,
        [leadTo(nothingWeCanDo)],
        `Should I start to evacuate the island?`,
        [leadTo(evacuate)],
        `Mosol Rei said something about a legend?`,
        [leadTo(legend)],
    ],
];

const nothingWeCanDo = (): DialogueTree => [
    player => [Mood.neutral, `So there is nothing we can do?`],
    trufitus => [Mood.neutral, `Not that I can think of.`],
    options => [`Oh, ok!`, [leadTo(ohOk)], `Should I start to evacuate the Island?`, [leadTo(evacuate)]],
];

const ohOk = (): DialogueTree => [
    player => [Mood.neutral, `Oh, ok!`],
    trufitus => [Mood.neutral, `Yes, it's a bit sad really, I liked that village.`],
    text => `Trufitus seems deeply touched...`,
    trufitus => [Mood.neutral, `Well, I hope you will excuse me, but I need to get back to my studies.`],
];

const evacuate = (): DialogueTree => [
    player => [Mood.neutral, `Should I start to evacuate the island?`],
    trufitus => [Mood.neutral, `Yes, that may be a good idea. Many people could die! If only there was a way to defeat her!`],
    options => [`Mosol Rei said something about a legend?`, [leadTo(legend)], `Will you pack your things now?`, [leadTo(packsNow)]],
];

const packsNow = (): DialogueTree => [
    player => [Mood.neutral, `Will you pack your things now?`],
    trufitus => [
        Mood.neutral,
        `I will wait and see what will happen. Maybe Rashiliyia does not have the power to strike too far from her resting place? But there are many things that I need to do now.`,
    ],
    options => [`Is her resting place important?`, [leadTo(restingPlace)], `Oh, ok!`, [leadTo(ohOk)]],
];

const restingPlace = (): DialogueTree => [
    player => [Mood.neutral, `Is her resting place important?`],
    trufitus => [
        Mood.neutral,
        `I believe it is! It might be that her physical remains are the focal point of her supernatural powers. It is said that many years ago, a group of adventurers once infiltrated her tomb to try to rid the world of Rashiliyia.`,
    ],
    trufitus => [Mood.neutral, `These adventurers reported seeing a wraith- like creature.`],
    trufitus => [
        Mood.neutral,
        `Although the adventurers disturbed Rashiliyia's bones, they were not able to properly sanctify them. And this is the most likely reason why she still plagues us today.`,
    ],
    trufitus => [
        Mood.neutral,
        `Of course, she only has to order one of her minions to move her bones and she can quite quickly and easily set up a new headquarters anywhere and continue to launch her plague of undead.`,
    ],
    options => [
        `What are minions?`,
        [leadTo(minions)],
        `What are onions?`,
        [leadTo(onions)],
        `Does she have any weaknesses?`,
        [leadTo(weakness)],
    ],
];

const minions = (): DialogueTree => [
    player => [Mood.neutral, `What are minions?`],
    trufitus => [
        Mood.neutral,
        `Minions are the fiendish undead creatures that she controls. She has very few living worshippers, but they need to be dealt with at some point.`,
    ],
    trufitus => [
        Mood.neutral,
        `Usually a strong creature of some sort will be guarding her remains. And of course, she is a very powerful spell caster herself. Not to be tackled lightly.`,
    ],
    options => [`Thanks for the information!`, [leadTo(thanksForInformation)], `Does she have any weaknesses?`, [leadTo(weakness)]],
];

const thanksForInformation = (): DialogueTree => [
    player => [Mood.neutral, `Thanks for the information!`],
    trufitus => [Mood.neutral, `What information?`],
    player => [Mood.neutral, `About Ah Za Rhoon and where it is.`],
    text => `Trufitus looks at you blankly...`,
    trufitus => [Mood.neutral, `Hmmm, well, you are welcome bwana.`],
];

const weakness = (): DialogueTree => [
    player => [Mood.neutral, `Does she have any weaknesses?`],
    trufitus => [
        Mood.neutral,
        `I am not sure, but the legend about her certainly is long. It's a pity that the temple of Ah Za Rhoon has crumbled as there may be some clues that could help us to defeat her.`,
    ],
    trufitus => [Mood.neutral, `I think the largest problem will be in locating her resting place.`],
    options => [`Why was it called Ah Za Rhoon?`, [leadTo(templesName)], `Is her resting place important?`, [leadTo(restingPlace)]],
];

const templesName = (): DialogueTree => [
    player => [Mood.neutral, `Why was it called Ah Za Rhoon?`],
    trufitus => [
        Mood.neutral,
        `It is from an ancient language. The direct translation is... 'Magnificence floating on water'. But my research makes me believe that the temple was built on land.`,
    ],
    trufitus => [
        Mood.neutral,
        `And most likely between large bodies of water, for example large lakes. However, many people have searched for the temple, and have failed. I would hate to see you waste your time on a pointless search like that.`,
    ],
    options => [
        `Thanks for the information!`,
        [leadTo(thanksForInformation)],
        `Do you know anything more about the temple?`,
        [leadTo(temple)],
        `I am going to search for Ah Za Rhoon!`,
        [leadTo(searchesFor)],
        `It's a pity that I can't search for Ah Za Rhoon now.`,
        [leadTo(pity)],
    ],
];

const pity = (player: Player): DialogueTree => [
    player => [Mood.neutral, `It's a pity that I can't search for Ah Za Rhoon now.`],
    trufitus => [
        Mood.neutral,
        `Well, I understand. Perhaps you can search for it another time? Come back when you think you're ready. Excuse me now won't you while I return to my studies.`,
    ],
    execute(() => player.sendMessage('Trufitus goes back to his studies.')),
];

const temple = (): DialogueTree => [
    player => [Mood.neutral, `Do you know anything more about the temple?`],
    trufitus => [Mood.neutral, `Not much... I would say that is about it...`],
    trufitus => [
        Mood.neutral,
        `Even the great priest Zadimus who built the temple did not survive. Some say that Rashiliyia caused the temple to collapse.`,
    ],
    trufitus => [
        Mood.neutral,
        `She was angry at Zadimus for not returning her affections. She was a great sorceress even before they met.`,
    ],
    options => [
        `Tell me more.`,
        [leadTo(tellsMore)],
        `Are there any traps there?`,
        [leadTo(traps)],
        `Thanks for the information!`,
        [leadTo(thanksForInformation)],
    ],
];

const tellsMore = (): DialogueTree => [
    player => [Mood.neutral, `Tell me more.`],
    trufitus => [Mood.neutral, `I don't know anymore. You're very demanding aren't you!`],
    options => [
        `Thanks for the information!`,
        [leadTo(thanksForInformation)],
        `Do you know anything more about the temple?`,
        [leadTo(temple)],
        `I am going to search for Ah Za Rhoon!`,
        [leadTo(searchesFor)],
        `It's a pity that I can't search for Ah Za Rhoon now.`,
        [leadTo(pity)],
    ],
];

const traps = (): DialogueTree => [
    player => [Mood.neutral, `Are there any traps there?`],
    trufitus => [
        Mood.neutral,
        `How am I supposed to know? A lot of what I know is most probably wrong but some of it seems right to me. Excuse me but I must get back to my studies.`,
    ],
];

const searchesFor = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I am going to search for Ah Za Rhoon!`],
    trufitus => [
        Mood.quiz,
        `What?! You must be crazy! That place has passed into myth and legend, it has been buried under rubble for years. It's most likely buried 20 men deep, and that's if you can actually find it.`,
    ],
    trufitus => [
        Mood.neutral,
        `Are you sure you're going to go and look for it? I may be able to do some research into this if you agree. Only I don't want to waste my time if you're not serious about this!`,
    ],
    options => [
        `Yes, I will seriously look for Ah Za Rhoon and I'd appreciate your help.`,
        [
            player => [Mood.neutral, `Yes, I will seriously look for Ah Za Rhoon and I'd appreciate your help.`],
            trufitus => [
                Mood.neutral,
                `Ok then Bwana, good luck with your quest, and remember to stock up well with adventuring supplies before setting off. You never know how useful some fairly ordinary things might be when you're adventuring.`,
            ],
            execute(() => begins(player)),
            trufitus => [
                Mood.neutral,
                `I'll hold on to this Wampum belt for you for the time being. I'll give it back to you when we have completed this quest.`,
            ],
        ],
        `Actually, now it comes to it, I'm having second thoughts.`,
        [
            player => [Mood.neutral, `Actually, now it comes to it, I'm having second thoughts.`],
            trufitus => [
                Mood.neutral,
                `Well, I understand. Perhaps you can search for it another time? Come back when you think you're ready. Excuse me now won't you while I return to my studies.`,
            ],
        ],
    ],
];

export const legend = (): DialogueTree => [
    player => [Mood.neutral, `Mosol Rei said something about a legend?`],
    trufitus => [Mood.neutral, `Ah, yes, there is a legend, but it is lost in the midst of antiquity...`],
    trufitus => [
        Mood.neutral,
        `The last place to hold any details regarding this mystery was in the temple of Ah Za Rhoon....and that has long since vanished... it crumbled into dust...`,
    ],
    options => [`Why was it called Ah Za Rhoon?`, [leadTo(templesName)], `Do you know anything more about the temple?`, [leadTo(temple)]],
];

const aboutMosol = (): DialogueTree => [
    player => [Mood.neutral, `What do you know about Mosol Rei?`],
    trufitus => [Mood.neutral, `I know he is a brave warrior, he lives in a village south of here. Your journeys have taken you far!`],
    options => [`What do you know about Rashiliyia?`, [leadTo(rashiliyia)], `Do you trust him?`, [leadTo(trustsMosol)]],
];

const trustsMosol = (): DialogueTree => [
    player => [Mood.neutral, `Do you trust him?`],
    trufitus => [Mood.neutral, `He is a little headstrong, but for the right reasons. I think he is generally to be trusted.`],
    options => [`What do you know about Rashiliyia?`, [leadTo(rashiliyia)], `Mosol Rei said something about a legend?`, [leadTo(legend)]],
];

const showsBelt = (): DialogueTree => [
    player => [Mood.neutral, `Mosol gave me something to show you.`],
    trufitus => [Mood.neutral, `Oh yes, let me see it then.`],
    item => [Item.belt, `You show Trufitus the Wampum belt, he studies it for a long time.`],
    trufitus => [Mood.neutral, `Yes, things do look very bad indeed.`],
    options => [`What do you know about Rashiliyia?`, [leadTo(rashiliyia)], `Mosol Rei said something about a legend?`, [leadTo(legend)]],
];

const onions = (): DialogueTree => [
    player => [Mood.neutral, `What are onions?`],
    text => `Trufitus looks at you blankly`,
    trufitus => [Mood.neutral, `Surely you mean Minions?`],
    player => [Mood.neutral, `Yes of course, I mean Minions, what made you think I said Onions?`],
    text => `Trufitus frowns at you but continues about...minions...`,
    trufitus => [
        Mood.neutral,
        `Minions are the fiendish undead creatures that Rashiliyia controls. She has very few living worshippers, but they need to be dealt with at some point.`,
    ],
    trufitus => [Mood.neutral, `Usually a strong creature of some sort will be guarding the bones and it is not to be tackled lightly.`],
];
