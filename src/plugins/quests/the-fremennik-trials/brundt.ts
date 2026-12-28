import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, VOTES_NEEDED, begins, fremennikName, isFremennik, isUnderWay, sibling, votesOf } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Brundt the Chieftain, in the longhall: viking_brundt.rs2, whose every line of the quest OSRS's transcript has too. */
export const BRUNDT = 'rs:brundt_the_chieftain';

const place = (): DialogueTree => [
    player => [Mood.quiz, `What is this place?`],
    brundt => [
        Mood.happy,
        `This place? Why, this is Rellekka! Homeland of all Fremennik! I do not recognise your face outerlander; Where do you come from?`,
    ],
    player => [Mood.neutral, `That's not important...`],
    brundt => [Mood.quiz, `Hmmm... I will not press the issue then outerlander. How may my tribe and I help you?`],
    options => [
        `Do you have any quests?`,
        [leadTo(quests)],
        `Why will no-one talk to me?`,
        [leadTo(noone)],
        `Why do you call me outerlander?`,
        [leadTo(why)],
        `I seek an army to destroy Asgarnia!`,
        [leadTo(army)],
        `Who are the Fremennik?`,
        [leadTo(who)],
    ],
];

const noone = (): DialogueTree => [
    player => [Mood.quiz, `Why will no-one talk to me?`],
    brundt => [
        Mood.neutral,
        `Do not take it personally, outerlander! We are a simple people, and it is our experience that keeping ourselves to ourselves is best. This is why speaking to outerlanders is forbidden.`,
    ],
    brundt => [
        Mood.neutral,
        `We do not wish to enter war with the outerlanders and their strange magics, so we limit all unauthorised communication.`,
    ],
    player => [Mood.quiz, `Then how come you're talking to me?`],
    brundt => [
        Mood.neutral,
        `Ah, this is because I am the chieftain. I am the one who authorises contact. You will not find many of my tribe so forthcoming with you, as I.`,
    ],
    player => [Mood.quiz, `Is there a way for you to authorise your tribe to talk to me then?`],
    brundt => [Mood.neutral, `Well, there is one way... but I doubt it is of any interest to you.`],
    leadTo(veryInterested),
];

const why = (): DialogueTree => [
    player => [Mood.quiz, `Why do you call me outerlander?`],
    brundt => [
        Mood.neutral,
        `Do not take it as an insult, outerlander. For us, this town is the center of all. Anyone not born here, or that we do not know and trust is an outerlander.`,
    ],
    player => [Mood.neutral, `So it basically means stranger?`],
    brundt => [
        Mood.neutral,
        `Aye, but that is an outerlander word. We do not judge someones ways by their name. It simply means one from the outerlands, or one not from Rellekka.`,
    ],
    brundt => [Mood.neutral, `I know our customs are foreign to you; perhaps you would like me to explain something else?`],
    options => [
        `Do you have any quests?`,
        [leadTo(quests)],
        `Why will no-one talk to me?`,
        [leadTo(noone)],
        `I seek an army to destroy Asgarnia!`,
        [leadTo(army)],
        `Who are the Fremennik?`,
        [leadTo(who)],
    ],
];

const who = (): DialogueTree => [
    player => [Mood.quiz, `Who are the Fremennik?`],
    brundt => [
        Mood.neutral,
        `It is the name we call ourselves. Outerlanders tend to call us 'Barbarian', but they do not understand our ways...`,
    ],
    options => [
        `Do you have any quests?`,
        [leadTo(quests)],
        `Why will no-one talk to me?`,
        [leadTo(noone)],
        `Why do you call me outerlander?`,
        [leadTo(why)],
        `Who are the Fremennik?`,
        [leadTo(who)],
    ],
];

const army = (): DialogueTree => [
    player => [Mood.angry, `I seek an army to destroy Asgarnia!`],
    brundt => [
        Mood.neutral,
        `We will have no part in the squabbles of outerlander tribes. Their magics are strange and deadly to us, as we learnt long ago.`,
    ],
    brundt => [
        Mood.neutral,
        `If this is all that you came here for, then you have had a wasted journey. If you are looking for something else, then speak now for my patience dwindles.`,
    ],
    options => [
        `Do you have any quests?`,
        [leadTo(quests)],
        `Why will no-one talk to me?`,
        [leadTo(noone)],
        `Why do you call me outerlander?`,
        [leadTo(why)],
        `Who are the Fremennik?`,
        [leadTo(who)],
    ],
];

const quests = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Do you have any quests?`],
    ...(isFremennik(player)
        ? [
              brundt => [
                  Mood.neutral,
                  `Not at the moment ${fremennikName(player)}. Rest assured, should your services to the Fremennik be required, I will call upon you.`,
              ],
          ]
        : [
              brundt => [
                  Mood.neutral,
                  `Quests, you say outerlander? Well, I would not call it a quest as such, but if you are brave of heart and strong of body, perhaps...`,
              ],
              brundt => [Mood.neutral, `No, you would not be interested. Forget I said anything, outerlander.`],
              options => [
                  `Yes, I am interested.`,
                  [leadTo(veryInterested)],
                  `No, I'm not interested.`,
                  [
                      player => [Mood.neutral, `You're right. I really couldn't care less.`],
                      brundt => [
                          Mood.sad,
                          `It is as I thought outerlander. Your kind care nothing for the Fremennik, and we feel the same about you. This is the way of the world.`,
                      ],
                  ],
              ],
          ]),
];

const veryInterested = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Actually, I would be very interested to hear what you have to offer.`],
    brundt => [
        Mood.neutral,
        `You would? These are unusual sentiments to hear from an outerlander! My suggestion was going to be that if you crave adventure and battle,`,
    ],
    brundt => [
        Mood.neutral,
        `and your heart sings for glory, then perhaps you would be interested in joining our clan, and becoming a Fremennik yourself?`,
    ],
    player => [Mood.quiz, `What would that involve exactly?`],
    brundt => [
        Mood.neutral,
        `Well, there are two ways to become a member of our clan and call yourself a Fremennik: be born a Fremennik, or be voted in by our council of elders.`,
    ],
    player => [
        Mood.quiz,
        `Well, I think I've missed the first way, but how can I get the council of elders to vote to let me join your clan?`,
    ],
    brundt => [
        Mood.neutral,
        `Well, that I cannot answer myself. You will need to speak to each of them and see what they require of you as proof of your dedication.`,
    ],
    brundt => [
        Mood.neutral,
        `There are twelve council members around this village; you will need to gain a majority vote of at least seven councillors in your favour.`,
    ],
    brundt => [Mood.neutral, `So what say you? Give me the word, and I will tell all of my tribe of your intentions, be they yea or nay.`],
    options => [
        `I want to become a Fremennik!`,
        [
            execute(() => begins(player)),
            player => [Mood.happy, `I think I would enjoy the challenge of becoming an honorary Fremennik. Where and how do I start?`],
            brundt => [
                Mood.neutral,
                `As I say outerlander, you must find and speak to the twelve members of the council of elders, and see what tasks they might set you.`,
            ],
            brundt => [
                Mood.neutral,
                `If you can gain the support of seven of the twelve, then you will be accepted as one of us without question.`,
            ],
        ],
        `I don't want to become a Fremennik.`,
        [
            player => [
                Mood.angry,
                `No way do I want to become like YOU! Forget you, and forget your whole stupid town! You're a bunch of stupid primitives, from what I've seen!`,
            ],
            brundt => [
                Mood.sad,
                `I am sorry to say that I expected such a response from an outerlander. I thought perhaps you might have been different to all the others...`,
            ],
        ],
    ],
];

const hat = (player: Player): DialogueTree => [
    player => [Mood.happy, `Nice hat!`],
    ...(isFremennik(player)
        ? [
              brundt => [
                  Mood.neutral,
                  `Aye, that it is ${sibling(player)} ${fremennikName(player)}. Should you desire one of your own, you should go to Skulgrimen's shop and see what they have available!`,
              ],
          ]
        : [brundt => [Mood.angry, `Do not mock me outerlander; this helm has saved my life more times than I care to recall right now.`]]),
];

const hello = (player: Player): DialogueTree => [
    player => [Mood.happy, `I just came to say hello.`],
    brundt => [
        Mood.neutral,
        `Well met, ${sibling(player)} ${fremennikName(player)}. It is always good to see your face in glorious Rellekka once more!`,
    ],
];

const history = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Can I hear the history of your people?`],
    brundt => [
        Mood.happy,
        `Why, of course ${fremennikName(player)}! Do not say 'your people' like that, for you are now a Fremennik yourself! What did you want to hear of?`,
    ],
    options => [
        `Tell me of the finding of Koschei`,
        [leadTo(koschei)],
        `Tell me of the lands to the North`,
        [leadTo(north)],
        `Tell me of the outerlanders`,
        [leadTo(outerlander)],
        `Don't tell me anything`,
        [leadTo(nothing)],
    ],
];

const koschei = (player: Player): DialogueTree => [
    player => [
        Mood.neutral,
        `I'm interested in finding out about that mysterious warrior I fought as part of Thorvalds' combat trial. His name is Koschei I believe.`,
    ],
    brundt => [
        Mood.neutral,
        `Ah... the deathless one... We do not even know if Koschei is his name, when we found him he had no memory, he was simply repeating that single word.`,
    ],
    brundt => [
        Mood.neutral,
        `Whatever happened to him must have rattled his soul so hard that his memory ran away from him, and he has not yet found it's hiding place.`,
    ],
    player => [Mood.quiz, `So how exactly did you find him?`],
    brundt => [
        Mood.neutral,
        `Well, it was a raiding party like any other. We had just struck one of the smaller northern islands to harvest supplies by combat, as our laws allow,`,
    ],
    brundt => [
        Mood.neutral,
        `hen we saw a figure in the icey waters. As we were at least a 3 week sail from any port, and saw no other ships nearby, he must have been there some time.`,
    ],
    brundt => [
        Mood.neutral,
        `We could not leave someone to the cold death of the ocean, even an outerlander, so we fished him aboard. He muttered continually, but his words made no sense.`,
    ],
    brundt => [
        Mood.neutral,
        `He had no clothes or possessions with him, and seemed to have been burnt somehow before he had landed in the water.`,
    ],
    brundt => [
        Mood.neutral,
        `I cannot help but wonder what burnt him, for as you may have seen, he is incredibly powerful and resistant to damage by any means I know of!`,
    ],
    brundt => [
        Mood.neutral,
        `Anyway, we decided to bring him back to Rellekka, for he did not seem of good health or sound mind, and simply repeated the word Koschei over and over`,
    ],
    brundt => [
        Mood.neutral,
        `Yrsa tended to him for many weeks, until one day it was as though a new soul had entered his burnt and broken body.`,
    ],
    brundt => [
        Mood.neutral,
        `He suddenly left her house one day, fully healed, and able to speak to us as though nothing had happened to him.`,
    ],
    brundt => [
        Mood.neutral,
        `He still had no recollection of how he had come to be in the icey ocean, or of who he was, or where he had come from, but this did not matter to us or him.`,
    ],
    brundt => [
        Mood.neutral,
        `He took his trials of adulthood, as you did, and has been a boon to our clan ever since. Someday I fear he may regain his memory, and leave us for his past...`,
    ],
    brundt => [
        Mood.neutral,
        `But I will always respect any decision he decides to make should that day ever come upon us. Until then, he is more than welcome to stay here.`,
    ],
    brundt => [Mood.neutral, `So, ${fremennikName(player)}. Was there anything more you wished to hear?`],
    options => [
        `Tell me of the lands to the North`,
        [leadTo(north)],
        `Tell me of the outerlanders`,
        [leadTo(outerlander)],
        `Don't tell me anything`,
        [leadTo(nothing)],
    ],
];

const north = (player: Player): DialogueTree => [
    player => [Mood.quiz, `I would like to hear of the lands across the ocean to the North.`],
    brundt => [
        Mood.neutral,
        `Well, I think the best thing for you would be to go to the docks and ask to join one of our longboats on a journey.`,
    ],
    brundt => [
        Mood.neutral,
        `My affairs are concentrated mostly on Rellekka, so my knowledge is not great, but I will happily share what I do know with you ${fremennikName(player)}.`,
    ],
    brundt => [
        Mood.neutral,
        `North of this town the atmosphere becomes bitterly cold. There are a number of small inhabited islands that we have sea routes with.`,
    ],
    brundt => [
        Mood.neutral,
        `The largest of these is possibly Miscellania, although I hear that there has been some recent incident with their monarch, but I don't know the details.`,
    ],
    brundt => [
        Mood.neutral,
        `There is also of course the island of the moon clan, who change with the tides. They are our bitterest enemies, and we are currently at war with them.`,
    ],
    brundt => [
        Mood.neutral,
        `They are an evil people, equally cursed and blessed by the magic in their blood. Beyond those islands, there is the large frozen wasteland we call Acheron.`,
    ],
    brundt => [Mood.neutral, `It is an inhospitable land, and you will need an agile and sturdy body just to keep alive in it's perils.`],
    brundt => [
        Mood.neutral,
        `As I say, my knowledge outside of this town is rather limited, and I know no more than this. Was there anything else you wished to hear tell of?`,
    ],
    options => [
        `Tell me of the finding of Koschei`,
        [leadTo(koschei)],
        `Tell me of the outerlanders`,
        [leadTo(outerlander)],
        `Don't tell me anything`,
        [leadTo(nothing)],
    ],
];

const outerlander = (): DialogueTree => [
    player => [Mood.quiz, `I would like to hear a little of the history between the Fremenniks and the outerlanders.`],
    brundt => [
        Mood.neutral,
        `Ah, now that is something I know a great deal about. Believe it or not, all outerlanders were once orginally Fremenniks.`,
    ],
    brundt => [
        Mood.neutral,
        `When first man came to these lands all were Fremenniks, and followed our ways. We lived a happy life, and never settled in one place for long.`,
    ],
    brundt => [
        Mood.neutral,
        `We travelled by boat along the coastlines, never taking more from the land than could be regrown by the same time in the following year.`,
    ],
    brundt => [
        Mood.neutral,
        `However, many moons past, some of our tribesmen were weary of constantly travelling the lands, and decided to build themselves permanent homes.`,
    ],
    brundt => [
        Mood.neutral,
        `Unfortunately, the other races that had also migrated here did not like this. They waged war against us at every opportunity.`,
    ],
    brundt => [
        Mood.neutral,
        `We were driven mostly to the coastlines, where we could escape by boat when attacked. Remember, at this time we had no real way to defend against constant attack.`,
    ],
    brundt => [
        Mood.neutral,
        `Then one day one of our Seers, whose name has been lost in the telling of this tale, discovered a cave full of strange rocks.`,
    ],
    brundt => [
        Mood.neutral,
        `This rock would never be consumed, no matter how much we took, and sparkled at its peak, and broke off in small and regular sized chunks when mined.`,
    ],
    brundt => [
        Mood.neutral,
        `Stranger than this, we found that these rocks would become filled with power when taken to certain places across this land!`,
    ],
    brundt => [
        Mood.neutral,
        `There was a terrible argument in our tribe! Some said that we should take as many of these rocks as we could, and use them in defending against our enemies attacks!`,
    ],
    brundt => [
        Mood.neutral,
        `Others said that we had found a place that belonged only to the gods, and that should we steal what was not ours we would find only torment and misery.`,
    ],
    brundt => [
        Mood.neutral,
        `We voted on this, and decided that it was in the best interests of the tribe to leave these strange rocks where they lay, for the gods can be spiteful and cruel,`,
    ],
    brundt => [
        Mood.neutral,
        `especially to those who do not treat them with the respect they desire. Some of our number refused to accept this ruling by our council however.`,
    ],
    brundt => [
        Mood.neutral,
        `They began to mine these rocks, and set up transport systems to the various places of power that enchanted them.`,
    ],
    brundt => [
        Mood.neutral,
        `They even created temples at each of these places! This was going too far! We had no choice, but to expel them from our tribe forever!`,
    ],
    brundt => [
        Mood.neutral,
        `We turned our backs upon them, and let them know they would never be welcome back to our tribes until they had released themselves from the rocks.`,
    ],
    brundt => [
        Mood.neutral,
        `This is the tale of how the outerlanders came about; through stealing from the gods, and from betraying our ideals. This is why we show them no trust.`,
    ],
    brundt => [Mood.quiz, `Was there something else you wished to hear?`],
    options => [
        `Tell me of the finding of Koschei`,
        [leadTo(koschei)],
        `Tell me of the lands to the North`,
        [leadTo(north)],
        `Don't tell me anything`,
        [leadTo(nothing)],
    ],
];

const nothing = (): DialogueTree => [
    player => [Mood.neutral, `Actually, history isn't really my thing.`],
    brundt => [Mood.neutral, `Well let me know should you wish to hear our lore and histories. We value them highly.`],
];

const howItGoes = (player: Player, welcomes: () => void): DialogueTree => {
    const votes = votesOf(player);
    if (votes === 0) {
        return [
            player => [Mood.sad, `I don't have any votes yet.`],
            brundt => [
                Mood.neutral,
                `Go and speak to the twelve members of the council of elders who live in this village. I am sure at least a few will be prepared to vote for you.`,
            ],
        ];
    }
    if (votes >= VOTES_NEEDED) {
        return [
            player => [Mood.happy, `I have seven members of the council prepared to vote in my favour now!`],
            brundt => [Mood.happy, `I know outerlander, for I have been closely monitoring your progress so far!`],
            brundt => [
                Mood.happy,
                `Then let us put the formality aside, and let me personally welcome you into the Fremennik! May you bring us honour!`,
            ],
            execute(welcomes),
        ];
    }
    return [
        ...(votes === 1
            ? [
                  player => [Mood.neutral, `I only have 1 vote so far.`],
                  brundt => [Mood.neutral, `Hmmm... well that is certainly a good start I would say. Keep up the good work!`],
              ]
            : [
                  player => [Mood.neutral, `I only have ${votes} votes so far.`],
                  brundt => [Mood.neutral, `Hmmm... you are doing very well so far, outerlander. Keep up the good work!`],
              ]),
        brundt => [Mood.neutral, `Remember: You need to get at least seven council votes to be accepted as a member of the Fremennik.`],
    ];
};

const greets = (player: Player, welcomes: () => void): DialogueTree => {
    if (isFremennik(player)) {
        return [
            brundt => [
                Mood.neutral,
                `Hello again ${sibling(player)} ${fremennikName(player)}! I hope your travels have brought you wealth and joy! What compels you to visit me on this day?`,
            ],
            options => [
                `I just came to say hello`,
                [leadTo(hello)],
                `Do you have any quests?`,
                [leadTo(quests)],
                `Nice hat!`,
                [leadTo(hat)],
                `Can I hear the history of your people?`,
                [leadTo(history)],
            ],
        ];
    }
    if (!isUnderWay(player)) {
        return [
            brundt => [Mood.neutral, `Greetings outerlander!`],
            options => [
                `What is this place?`,
                [leadTo(place)],
                `Why will no-one talk to me?`,
                [leadTo(noone)],
                `Do you have any quests?`,
                [leadTo(quests)],
                `Nice hat!`,
                [leadTo(hat)],
            ],
        ];
    }
    return [
        brundt => [Mood.neutral, `Greetings again outerlander! How goes your attempts to gain votes with the council of elders?`],
        ...orOfTheFlower(player, BRUNDT, [
            ...howItGoes(player, welcomes),
            ...(votesOf(player) < VOTES_NEEDED
                ? [
                      brundt => [
                          Mood.neutral,
                          `If you need any help with your trials, I suggest you speak to Askeladden. He is currently doing his own trials of manhood to become a true Fremennik.`,
                      ],
                  ]
                : []),
        ]),
    ];
};

/** Once the scroll is put away. */
export const givesName = (player: Player): void =>
    void player.showWhenFree(
        () =>
            void dialogue(
                [player, { npc: BRUNDT, key: 'brundt' }],
                [
                    brundt => [
                        Mood.neutral,
                        `From this day onward, you are outerlander no more! In honour of your acceptance into the Fremennik You gain a new name to be known as; You will now be called ${fremennikName(player)}.`,
                    ],
                ],
            ),
        { wait: 1 },
    );

export const talkToBrundt: npcInteractionActionHandler = async ({ player, npc }) => {
    let isWelcome = false;
    await dialogue(
        [player, ...bothAs(npc, 'brundt')],
        greets(player, () => (isWelcome = true)),
    );
    if (isWelcome && isUnderWay(player)) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
