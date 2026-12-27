import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { isWoman } from '@plugins/random-events/core/manners';
import { STATUETTE, Stage, carries, isDone, reaches, stageOf } from './stages';

/**
 * Awusah, the mayor of Nardah: OSRS 1788, t4769 to t4784 and t5346 to t5361, with its faces, and for what was not asked there the OSRS wiki's transcript of the quest
 * (16 December 2026), four fifths of which RuneScape's has word for word.
 *
 * UNVERIFIED (SE-A): the faces of what is not in the recording, which are ours. A recording or a film of those talks would settle them.
 */
export const MAYOR = 'rs:awusah_the_mayor';

const MUST_GO = "I'm sorry to hear of your plight, but I must be going.";
const goesOn = (player: Player): DialogueTree => [player => [Mood.neutral, MUST_GO]];

/**
 * UNVERIFIED (SE-K): the two answers are the player's own next lines, as in the quests whose start is on film: The Restless Ghost (12 December 2006)
 * and Black Knights' Fortress (2007). OSRS asks "Start the Spirits of the Elid quest?" here, as it does before every quest since some later year. A
 * film of 2006 or 2007 of the start would settle it.
 */
const WILL_LOOK = 'Ok I will have a look around and see what I can do.';

const aboutTheCurse = (player: Player): DialogueTree => [
    options => [
        'So what do you do for water now?',
        [
            player => [Mood.quiz, 'So what do you do for water now?'],
            mayor => [
                Mood.sad,
                "Well it's tough. There is a guy who calls himself Ali the carter down in the market. He's from Pollnivneach, so the curse doesn't seem to have affected him. He's got a cart full of water which he's selling to the people here.",
            ],
            mayor => [
                Mood.neutral,
                "Unfortunately in typical Pollnivneach style he's taking the opportunity to sell the water at outrageous prices because he knows we are desperate. Oh and Rokuh has developed something quite remarkable, called a choc ice which is helping people stay cool.",
            ],
            leadTo(aboutTheCurse),
        ],
        'Any idea how you got this curse?',
        [
            player => [Mood.quiz, 'Any idea how you got this curse?'],
            mayor => [
                Mood.shifty,
                'Well we think it was because we were negligent in our duty to protect a priest of Saradomin. He came to us a few weeks ago from the north and we welcomed him into our town. He taught us much of the wisdom of Saradomin. Then about a week ago, we found him dead by the river. It seems unlikely that it is coincidence we were then cursed. If you look around the town you might be able to find out more.',
            ],
            options => [
                WILL_LOOK,
                [
                    execute(() => reaches(player, Stage.started)),
                    player => [Mood.happy, WILL_LOOK],
                    mayor => [Mood.happy, 'Good luck to you.'],
                ],
                MUST_GO,
                goesOn(player),
            ],
        ],
        MUST_GO,
        goesOn(player),
    ],
];

const welcomes = (player: Player): DialogueTree => [
    mayor => [Mood.happy, 'Many salutations to you. What brings you to our little town?'],
    options => [
        'I am an adventurer in search of quests.',
        [
            player => [Mood.happy, 'I am an adventurer in search of quests.'],
            mayor => [
                Mood.neutral,
                'Hmm, well that could be quite fortuitous. We really could do with some help here. Our town seems to have come under a curse, and we are desperate to get it removed.',
            ],
            player => [Mood.quiz, 'A curse? What sort of curse?'],
            mayor => [
                Mood.sad,
                'Well first of all our fountain, which has served us for many years, suddenly dried up. We then started transporting water from the river, but what we carried would always have completely dried up by the time we got it back to the village.',
            ],
            ...aboutTheCurse(player),
        ],
        "I'm just looking around.",
        [
            player => [Mood.neutral, "I'm just looking around."],
            mayor => [
                Mood.neutral,
                "Well we've not fallen on the best of times here, but there are a few shops to look around and we have someone selling a marvelous new invention called a choc ice..",
            ],
            mayor => [Mood.neutral, "Oh, and there's the old temple if you're interested in a bit of history."],
        ],
        "I'm passing through on my way to Menaphos.",
        [
            player => [Mood.neutral, "I'm passing through on my way to Menaphos."],
            mayor => [Mood.neutral, "Oh you don't want to go there. I hear rumours of plagues and the like."],
            player => [Mood.neutral, 'Thanks for the warning, but I might go and investigate anyway.'],
        ],
    ],
];

const ANY_PROGRESS = 'Many salutations to you. Have you made any progress in uncovering the reasons for our curse yet?';

const waitsForNews: DialogueTree = [
    mayor => [Mood.happy, ANY_PROGRESS],
    options => [
        'I am working on it.',
        [
            player => [Mood.neutral, 'I am working on it.'],
            mayor => [Mood.neutral, 'Please try your best, that water salesman is not doing much good for the economy of our town.'],
        ],
        'What was I meant to do again?',
        [
            player => [Mood.quiz, 'What was I meant to do again?'],
            mayor => [
                Mood.neutral,
                "Look around this town, see if you can uncover any information to why we were cursed and how the curse might be lifted. I suspect that it might be because a priest of Saradomin died while staying at our town, but that isn't much help in getting the curse lifted and it is possible I'm wrong anyway.",
            ],
        ],
        "I haven't really had the time to investigate.",
        [
            player => [Mood.neutral, "I haven't really had the time to investigate."],
            mayor => [Mood.sad, 'Well I hope somebody can find the time soon, the despair of the people of this town increases daily.'],
        ],
    ],
];

const PROTECT_FROM_MISSILES = 40;

const hearsOfTheSpirits = (player: Player): DialogueTree => [
    mayor => [Mood.happy, ANY_PROGRESS],
    player => [Mood.happy, 'Yes I have made some progress. It is the doing of the water spirits at the source of the river.'],
    mayor => [
        Mood.shock,
        "The Spirits of the Elid? I wasn't even sure if they weren't some old wives tale. Why would they do such a thing?",
    ],
    player => [Mood.neutral, 'Did you by any chance throw away a statuette of the goddess Elidinis recently?'],
    mayor => [
        Mood.neutral,
        "Oh that old thing. Yeah, the priest of Saradomin said we should get rid of that. He said we should become followers of Saradomin, and therefore we wouldn't need it.",
    ],
    player => [Mood.neutral, 'Well the spirits killed him for imparting that piece of advice about the statuette.'],
    mayor => [Mood.shock, 'Gasps!'],
    player => [
        Mood.neutral,
        'Apparently this town was brought about by Elidinis on the promise that its people would follow her. People here have been waning in their belief of Elidinis for a while now.',
    ],
    player => [Mood.shifty, 'It seems the casting away of the statue was the final straw.'],
    mayor => [
        Mood.sad,
        "Ohh that's not so good if only we hadn't thrown the statue away, we wouldn't have this water problem then. He was a very convincing priest though. He worked many wonders, for example if he prayed hard enough he became impervious to arrows. The way of Saradomin did seem very appealing.",
    ],
    ...(player.skills.getLevelForExp(player.skills.prayer.exp) >= PROTECT_FROM_MISSILES
        ? [
              player => [Mood.laugh, "Oh but that's easy, I can pray to protect myself from arrows too."],
              mayor => [Mood.shock, 'Then truly you are very powerful too!'],
          ]
        : []),
    player => [Mood.quiz, 'Where did you throw the statuette?'],
    mayor => [
        Mood.sad,
        "Ohh there's a strange deep crevice in the desert to the west of here. We threw it down there. I don't know if it's lost forever or not.",
    ],
    execute(() => reaches(player, Stage.knowsOfTheCrevice)),
    player => [Mood.neutral, "Well it's worth a look anyway."],
    mayor => [
        Mood.neutral,
        "If you could retrieve it for us we'll be very grateful. Even if it doesn't give us our water back, maybe it'll calm Shiratti down, she was not pleased at it being thrown away and she's been grumpy ever since.",
    ],
];

const ANY_LUCK = 'Have you had any luck retrieving our statuette yet?';

const waitsForTheStatuette: DialogueTree = [
    mayor => [Mood.quiz, ANY_LUCK],
    options => [
        "Not yet, but don't give up hope yet.",
        [
            player => [Mood.neutral, "Not yet, but don't give up hope yet."],
            mayor => [Mood.happy, 'Good luck, may Sarad.. errm I mean Elidinis guide you.'],
        ],
        'Where did you say you threw it again?',
        [
            player => [Mood.quiz, 'Where did you say you threw it again?'],
            mayor => [Mood.neutral, 'In a deep crevice to the west of this village.'],
        ],
    ],
];

const isAskedForHisSoul: DialogueTree = [
    mayor => [Mood.quiz, ANY_LUCK],
    player => [
        Mood.shifty,
        'Err, well I have made some progress. I met a genie down the crevice. He told me that he would give me the statuette in exchange for your soul.',
    ],
    mayor => [Mood.shock, "What! That's just asking to much. So, he want's to have my soul when my time to die comes?"],
    player => [Mood.shifty, 'Well not exactly, he sort of basically said I should remove it with a knife.'],
    mayor => [
        Mood.angry,
        "That's barbaric! I simply refuse. The price is too high. We'll just have to find other ways to get the town a good supply of water. Don't go bringing any knives near me.",
    ],
];

const seesTheStatuette: DialogueTree = [
    mayor => [Mood.quiz, ANY_LUCK],
    player => [
        Mood.happy,
        'Yes I finally got it. I had to destroy a pair of your shoes though. A crazy genie wanted a sole off your shoe in return for the statuette. I think he got souls and soles confused.',
    ],
    mayor => [
        Mood.neutral,
        "I suppose sacrificing a pair of shoes for the greater good of the town is reasonable. I don't begin to understand the ways of genies.",
    ],
    player => [
        Mood.neutral,
        "Yes I thought it best not to correct him. He's somewhat less dangerous than he might be if he's a collector of shoe soles.",
    ],
    mayor => [
        Mood.happy,
        'Anyway thanks for getting the statue back. You should take it to our temple and then we can see if our fountain starts working again.',
    ],
];

const hearsItIsLost: DialogueTree = [
    mayor => [Mood.quiz, ANY_LUCK],
    player => [Mood.sad, 'Well I did, but I lost it again.'],
    mayor => [
        Mood.sad,
        'That is not so good. You had best refind it then. I tend to find in life things often return to where you first got them.',
    ],
];

const isThankful = (player: Player): DialogueTree => [
    mayor => [Mood.happy, `Thank you kind ${isWoman(player) ? 'madam' : 'sir'}. The town is saved and the water is flowing freely.`],
    player => [Mood.happy, "You're welcome."],
    mayor => [Mood.happy, "What's more when we now pray at the shrine we now feel rejuvenated and healthier than ever!"],
    player => [Mood.neutral, "That's interesting to know."],
];

const talkAt = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        return isThankful(player);
    }
    if (stage >= Stage.hasStatuette) {
        return carries(player, STATUETTE) ? seesTheStatuette : hearsItIsLost;
    }
    if (stage >= Stage.dealt) {
        return isAskedForHisSoul;
    }
    if (stage >= Stage.knowsOfTheCrevice) {
        return waitsForTheStatuette;
    }
    if (stage >= Stage.heardTheSpirits) {
        return hearsOfTheSpirits(player);
    }
    return stage >= Stage.started ? waitsForNews : welcomes(player);
};

export const talkToMayor: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'mayor' }], talkAt(player));
};

/** A knife to the mayor himself. */
export const knifeOnMayor = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (isDone(player) || stageOf(player) < Stage.dealt) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await dialogue(
        [player, { npc, key: 'mayor' }],
        [
            mayor => [Mood.quiz, 'What do you think you are doing?'],
            player => [Mood.shifty, "Errm, I'm trying to remove your soul."],
            mayor => [Mood.shock, 'What, have you lost your mind?'],
            player => [
                Mood.neutral,
                "It's for the good of the village. I met a genie down the crevice. He told me that he would give me the statuette in exchange for your sole.",
            ],
            mayor => [
                Mood.angry,
                "That's barbaric! We'll just have to find other ways to get the town a good supply of water. Keep your knife away from me please.",
            ],
        ],
    );
};
