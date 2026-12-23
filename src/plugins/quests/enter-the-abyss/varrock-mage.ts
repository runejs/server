import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { wornGod } from './other-gods';
import { EMPTY_ORB, FULL_ORB, QUEST_ID, RESEARCH_NOTES, SMALL_POUCH, Stage, VARROCK_MAGE, stageOf, stateOf } from './stages';

/**
 * The Mage of Zamorak in Varrock's Chaos Temple. Box by box as the films have him (stages.ts), and where they do not go the RuneScape
 * wiki's transcript of the miniquest, whose older words are the films'.
 */
// UNVERIFIED (CQ-65): what no film picks: buying runes and annoying him, "All hail Zamorak!", "No" to helping him, three of the four
// questions about the orb, the talk about a lost orb, one in the bank and a full inventory, "So what is this 'abyss' stuff?" past its first box,
// the danger, and the menus after those; the RuneScape wiki's, and for the danger the OSRS transcript of 2021, which still has the
// skull. His faces and his cast at "Be QUIET or be DEAD!" are Lost City 377's. A film that picks them would settle each.

type Label =
    | 'intro'
    | 'choices'
    | 'buyRunes'
    | 'annoy'
    | 'hail'
    | 'nothing'
    | 'whereFrom'
    | 'help'
    | 'refuse'
    | 'giveOrb'
    | 'scrying'
    | 'bringOrb'
    | 'deliver'
    | 'lostOrb'
    | 'somethingToAsk'
    | 'whatToDo'
    | 'whatsInIt'
    | 'forEvil'
    | 'anotherOrb'
    | 'allClear'
    | 'reward'
    | 'afterwards'
    | 'abyssStuff'
    | 'dangerous'
    | 'teleportNow';

/** `human_casting` and `teleport_casting`, as Lost City 377 has him threaten the player. */
const THREAT = { animation: 811, graphic: { id: 111, height: 128, delay: 32 } };
/** The reward is two items. */
const ROOM_FOR_REWARD = 2;

const give = (player: Player, item: string): void => {
    giveOrDrop(player, { itemId: gameId(item), amount: 1 });
};

/** Every orb the player has, carried or banked. */
const takeOrbs = (player: Player): void => {
    for (const container of [player.inventory, player.bank]) {
        for (const orb of [EMPTY_ORB, FULL_ORB]) {
            container.findAll(gameId(orb)).forEach(slot => container.set(slot, null));
        }
    }
};

const CHOICES: [string, Label][] = [
    ["I'd like to buy some runes!", 'buyRunes'],
    ['Where do you get your runes from?', 'whereFrom'],
    ['All hail Zamorak!', 'hail'],
    ['Nothing, thanks.', 'nothing'],
];
const ORB_QUESTIONS: [string, Label][] = [
    ['What am I supposed to be doing again?', 'whatToDo'],
    ["What's in this for me, anyway?", 'whatsInIt'],
    ["You're not going to use this for evil are you?", 'forEvil'],
    ['Can I have another crystal ball thing?', 'anotherOrb'],
];
const ABYSS_QUESTIONS: [string, Label][] = [
    ["So what is this 'abyss' stuff?", 'abyssStuff'],
    ['Is this abyss dangerous?', 'dangerous'],
    ['Can you teleport me there now?', 'teleportNow'],
];

const menu = (goTo: GoTo<Label>, choices: [string, Label][]): DialogueTree => [
    options => choices.flatMap(([text, label]) => [text, [goTo(label)]]),
];
/** The questions but the one just answered. */
const others = (questions: [string, Label][], asked: Label): [string, Label][] => questions.filter(([, label]) => label !== asked);
const otherOrbQuestions = (goTo: GoTo<Label>, asked: Label): DialogueTree =>
    menu(goTo, [...others(ORB_QUESTIONS, asked), ["Nope, that's it!", 'allClear']]);

const asking = (player: Player, npc: Npc): Pick<Parts<Label>, 'intro' | 'choices' | 'buyRunes' | 'annoy' | 'hail' | 'nothing'> => ({
    intro: goTo => [
        mage => [
            Mood.neutral,
            'Ah, you again.\nWhat was it you wanted?\nThe Wilderness is hardly the appropriate place for a conversation now, is it?',
        ],
        goTo('choices'),
    ],
    choices: goTo => menu(goTo, CHOICES),
    buyRunes: goTo => [
        player => [Mood.happy, "I'd really like to buy some runes!"],
        mage => [
            Mood.neutral,
            'I do not conduct business in this pathetic city.\nSpeak to me in the wilderness if you desire to purchase runes from me.',
        ],
        player => [Mood.happy, 'Oh, please!'],
        mage => [Mood.neutral, 'No.'],
        player => [Mood.happy, 'Please?'],
        mage => [Mood.neutral, 'No!'],
        player => [Mood.quiz, 'Pretty please with sugar and cherries on top?'],
        mage => [Mood.angry, 'NO!'],
        player => [Mood.quiz, 'Pleeeeeeeeeease!'],
        mage => [Mood.angry, 'Stranger, I warn you I have a low tolerance for idiocy.'],
        mage => [Mood.neutral, 'Now are you going to stand here all day annoying me, or was there something that you actually wanted?'],
        ...menu(goTo, [["I'm going to stand here annoying you.", 'annoy'], ...others(CHOICES, 'buyRunes')]),
    ],
    annoy: () => [
        player => [Mood.happy, 'Actually, that standing here annoying you thing sounds pretty good.'],
        player => [Mood.happy, 'PLEEEEEEEEEAAAASE?\npleasepleasepleaseplease\npleasepleasepleaseplease\npleasepleasepleaseplease'],
        execute(() => {
            npc.playAnimation(THREAT.animation);
            npc.playGraphics(THREAT.graphic);
        }),
        mage => [Mood.angry, 'Be QUIET or be DEAD!'],
        player => [Mood.neutral, 'Wow, what a grouch...'],
    ],
    hail: goTo => [
        player => [Mood.happy, "All hail Zamorak!\nHe's the man!\nIf he can't do it, maybe some other guy can!"],
        mage => [
            Mood.confused,
            '...Okay.\nI appreciate your enthusiasm for Lord Zamorak stranger, but what exactly was it that you wanted?',
        ],
        goTo('choices'),
    ],
    nothing: () => [
        player => [Mood.neutral, "I didn't really want anything, thanks.\nI just like talking to random people I meet around the world."],
        mage => [Mood.neutral, '...I see.\nWell, in the future, do not waste my time, or you will feel the wrath of Zamorak upon you.'],
    ],
});

const agreeing = (player: Player): Pick<Parts<Label>, 'whereFrom' | 'help' | 'refuse' | 'giveOrb'> => ({
    whereFrom: goTo => [
        player => [Mood.quiz, "Where do you get your runes from?\nNo offence, but people around here don't exactly like 'your type'."],
        mage => [Mood.neutral, "My 'type'? Explain."],
        player => [Mood.neutral, 'You know...\nScary bearded men in dark clothing with unhealthy obsessions with destruction and stuff.'],
        mage => [
            Mood.neutral,
            "Hmmm.\nWell, you may be right, the foolish Saradominists that own this pathetic city don't appreciate loyal Zamorakians, it is true.",
        ],
        player => [Mood.quiz, "So you can't be getting your runes anywhere around here..."],
        mage => [
            Mood.neutral,
            'That is correct stranger.\nThe mysteries of manufacturing Runes is a closely guarded secret of the Zamorakian brotherhood.',
        ],
        player => [
            Mood.neutral,
            'Oh, you mean the whole teleporting to the Rune Essence mine, mining some essence, then using the talismans to locate the Rune Temples, then binding runes there?',
        ],
        player => [Mood.neutral, 'I know all about it...'],
        mage => [Mood.shock, 'WHAT?\nI... but... you...'],
        mage => [
            Mood.shock,
            "Tell me, this is important:\nYou know of the ancient temples?\nYou have been to a place where this 'rune essence' material is freely available?",
        ],
        mage => [Mood.shock, 'How did you get to such a place?'],
        player => [
            Mood.neutral,
            'Well, I helped deliver some research notes to Sedridor at the Wizards Tower, and he teleported me to a huge mine he said was hidden off to the North somewhere where I could mine essence.',
        ],
        mage => [Mood.shock, "And there is an abundant supply of this 'essence' there you say?"],
        player => [
            Mood.bored,
            'Yes, but I thought you said that you knew how to make runes?\nAll this stuff is fairly basic knowledge I thought.',
        ],
        mage => [Mood.neutral, 'No.\nNo, not at all.'],
        mage => [
            Mood.neutral,
            "We occasionally manage to plunder small samples of this 'essence' and we have recently discovered these temples you speak of, but I have never heard of these talismans before, and I was certainly not aware that this 'essence' substance is a heavily stockpiled resource at the Wizards Tower.",
        ],
        mage => [Mood.neutral, 'This changes everything.'],
        player => [Mood.quiz, 'How do you mean?'],
        mage => [
            Mood.neutral,
            'For many years there has been a struggle for power on this world.\nYou may dispute the morality of each side as you wish, but the stalemate that exists between my Lord Zamorak',
        ],
        mage => [
            Mood.neutral,
            "and that pathetic meddling fool Saradomin has meant that our struggles have become more secretive.\nWe exist in a 'cold war' if you will, each side fearful of letting the other gain too much power, and each side",
        ],
        mage => [
            Mood.neutral,
            'equally fearful of entering into open warfare for fear of bringing our struggles to the attention of... other beings.',
        ],
        player => [Mood.quiz, 'You mean Guthix?'],
        mage => [
            Mood.neutral,
            'Indeed.\nAmongst others.\nBut you now tell me that the Saradominist Wizards have the capability to mass produce runes, I can only',
        ],
        mage => [Mood.neutral, 'conclude that they have been doing so secretly for some time now.'],
        mage => [
            Mood.neutral,
            'I implore you adventurer, you may or may not agree with my aims, but you cannot allow such a one-sided shift in the balance of power to occur.',
        ],
        mage => [
            Mood.neutral,
            "Will you help me and my fellow Zamorakians to access this 'essence' mine?\nIn return I will share with you the research we have gathered.",
        ],
        options => titled('Help the Zamorakian Mage?', ['Yes', [goTo('help')], 'No', [goTo('refuse')]]),
    ],
    help: goTo => [
        player => [Mood.neutral, "Okay, I'll help you.\nWhat can I do?"],
        mage => [
            Mood.neutral,
            'All I need from you is the spell that will teleport me to this essence mine.\nThat should be sufficient for the armies of Zamorak to once more begin stockpiling magic for war.',
        ],
        player => [Mood.confused, "Oh.\nErm....\nI don't actually know that spell."],
        mage => [Mood.neutral, 'What?\nThen how do you access this location?'],
        player => [
            Mood.neutral,
            "Oh, well, people who do know the spell teleport me there directly.\nApparently they wouldn't teach it to me to try and keep the location secret.",
        ],
        mage => [Mood.neutral, 'Hmmm.\nYes, yes I see.\nVery well then, you may still assist us in finding this mysterious essence mine.'],
        player => [Mood.confused, 'How would I do that?'],
        goTo('giveOrb'),
    ],
    refuse: () => [
        player => [Mood.angry, "No, I don't want anything to do with you and trying to bribe me into helping isn't going to work on me."],
        mage => [Mood.neutral, 'As you wish, stranger.\nI will achieve my goals elsewhere.'],
    ],
    giveOrb: () => {
        if (!player.inventory.hasSpace()) {
            return [mage => [Mood.neutral, 'Come and speak to me again when you have some free space in your inventory.']];
        }
        return [
            execute(() => {
                give(player, EMPTY_ORB);
                player.setQuestProgress(QUEST_ID, Stage.scrying);
            }),
            mage => [
                Mood.neutral,
                'Here, take this scrying orb.\nI have cast a standard cypher spell upon it, so that it will absorb mystical energies that it is exposed to.',
            ],
            mage => [
                Mood.neutral,
                'Bring it with you and teleport to the rune essence location, and it will absorb the mechanics of the spell and allow us to reverse-engineer the magic behind it.',
            ],
            mage => [
                Mood.neutral,
                'The important part is that you must teleport to the essence location from three entirely separate locations.',
            ],
            mage => [
                Mood.neutral,
                'More than three may be helpful to us, but we need a minimum of three in order to triangulate the position of this essence mine.',
            ],
            mage => [Mood.quiz, 'Is that all clear, stranger?'],
            player => [Mood.neutral, 'Yeah, I think so.'],
            mage => [Mood.neutral, 'Good.\nIf you encounter any difficulties speak to me again.'],
        ];
    },
});

const scrying = (
    player: Player,
): Pick<
    Parts<Label>,
    'scrying' | 'bringOrb' | 'deliver' | 'lostOrb' | 'somethingToAsk' | 'whatToDo' | 'whatsInIt' | 'forEvil' | 'anotherOrb' | 'allClear'
> => {
    /** What the player says to "Have you managed", by the orb they have. */
    const orbAnswer = (): Label => {
        if (player.inventory.has(FULL_ORB)) {
            return 'deliver';
        }
        if (player.bank.has(FULL_ORB)) {
            return 'bringOrb';
        }
        return player.inventory.has(EMPTY_ORB) || player.bank.has(EMPTY_ORB) ? 'somethingToAsk' : 'lostOrb';
    };
    return {
        scrying: goTo => [
            mage => [Mood.confused, 'Well?\nHave you managed to use my scrying orb to obtain the information yet?'],
            goTo(orbAnswer()),
        ],
        bringOrb: () => [
            player => [Mood.neutral, 'Yes I have, but the orb is in my bank.'],
            mage => [Mood.angry, 'Then bring it here, fool!'],
        ],
        deliver: () => [
            player => [Mood.happy, "Yes I have!\nI've got it right here!"],
            execute(() => {
                takeOrbs(player);
                player.setQuestProgress(QUEST_ID, Stage.orbDelivered);
            }),
            mage => [Mood.happy, 'Excellent.\nGive it here, and I shall examine the findings.\nSpeak to me in a small while.'],
        ],
        lostOrb: goTo => {
            const lost: DialogueTree = [player => [Mood.shifty, 'Uh...\nNo....\nI kind of lost that orb thingy that you gave me...']];
            if (!player.inventory.hasSpace()) {
                return [...lost, mage => [Mood.angry, 'I can offer a replacement, but not if you have no room to accept it, fool.']];
            }
            return [
                ...lost,
                execute(() => give(player, EMPTY_ORB)),
                mage => [Mood.angry, 'What?\nIncompetent fool.\nTake this. And do not make me regret allying myself with you.'],
                player => [Mood.confused, 'Actually, I had something I wanted to ask you...'],
                mage => [Mood.confused, 'I assumed the task to be self-explanatory.\nWhat is it you wish to know?'],
                ...menu(goTo, ORB_QUESTIONS),
            ];
        },
        somethingToAsk: goTo => [
            player => [Mood.confused, 'No...\nActually, I had something I wanted to ask you...'],
            mage => [Mood.confused, 'I assumed the task to be self-explanatory.\nWhat is it you wish to know?'],
            ...menu(goTo, ORB_QUESTIONS),
        ],
        whatToDo: goTo => [
            player => [Mood.quiz, 'Please excuse me, I have a very bad short term memory. What exactly am I supposed to be doing again?'],
            mage => [
                Mood.confused,
                'I am slightly concerned about your capability for this mission, if you cannot even recall such a simple task...',
            ],
            mage => [
                Mood.neutral,
                "All I wish for you to do is to teleport to this 'rune essence' location from three different locations while carrying the scrying orb I gave you.\nIt will collect the data as you teleport, and if you then",
            ],
            mage => [Mood.neutral, 'bring it to me I will be able to use it to further my own investigations.'],
            player => [Mood.quiz, 'So you want me to teleport to the rune essence mine while carrying the scrying ball?'],
            mage => [Mood.neutral, 'That is correct.'],
            player => [Mood.quiz, 'And I need to teleport into the essence mine from three different locations?'],
            mage => [Mood.neutral, 'That is also correct.'],
            player => [Mood.confused, 'Okay...\nI think I understand that...'],
            mage => [Mood.neutral, 'That is good to know.\nIs there something else you need clarifying?'],
            ...otherOrbQuestions(goTo, 'whatToDo'),
        ],
        whatsInIt: goTo => [
            player => [Mood.quiz, "I just want to know one thing:\nWhat's in this for me?"],
            mage => [Mood.neutral, 'Well now, I can certainly understand that attitude.'],
            mage => [
                Mood.neutral,
                'From what you tell me, the Saradominist wizards have given you access to the rune essence mine, but your method of reaching the temples used to bind this essence is random and counter-productive.',
            ],
            mage => [
                Mood.neutral,
                'I, on the other hand, have information on quickly accessing these temples, yet my methods of procuring essence are time consuming and useless as a means of mass production.',
            ],
            mage => [
                Mood.neutral,
                'I think you can see for yourself how this may benefit both of us: you allow me the knowledge of finding plentiful essence, and I will in return show you the secret of these temples.',
            ],
            player => [Mood.neutral, 'Yeah, okay, fair enough.'],
            mage => [Mood.quiz, 'Was there anything else?'],
            ...otherOrbQuestions(goTo, 'whatsInIt'),
        ],
        forEvil: goTo => [
            player => [
                Mood.shifty,
                "If I help you with this...\nI'd just like to keep my conscience clear and know that you're not going to use whatever information I give to you in the pursuit of evil and badness and stuff.",
            ],
            mage => [
                Mood.neutral,
                'Very well, if it makes you feel any better;\nI promise you that any knowledge you provide me with, absolutely will not be used in the service of anything more evil than what I was already planning on doing anyway.',
            ],
            mage => [Mood.neutral, 'I hope that sets your conscience at rest.'],
            player => [Mood.quiz, 'You know...\nIn a weird way it actually does...'],
            mage => [Mood.neutral, 'Excellent.\nWas there anything else?'],
            ...otherOrbQuestions(goTo, 'forEvil'),
        ],
        anotherOrb: goTo => [
            player => [Mood.shifty, 'This crystal ball thingy is kind of nifty.\nCan I have another one?'],
            mage => [
                Mood.neutral,
                "It is not a 'crystal ball thingy'.\nIt is a precision made magical instrument called a scrying orb.\nDo you have some particular need for another one?",
            ],
            player => [Mood.happy, 'Not really, I just like to fill up my bank with cool looking stuff.'],
            mage => [Mood.neutral, 'Then no, no you may not have another one. One will be sufficient for the task at hand.'],
            player => [Mood.shifty, 'Erm...\nBut I lost the one you gave me...\nCan I have another one then?'],
            mage => [
                Mood.neutral,
                player.inventory.has(EMPTY_ORB)
                    ? "No you haven't.\nI can see that you have it there in your backpack.\nNow quit your foolishness and get on with the task in hand!"
                    : "No you haven't.\nYou have it in your bank.\nNow get on with it!",
            ],
            ...otherOrbQuestions(goTo, 'anotherOrb'),
        ],
        allClear: () => [
            player => [Mood.neutral, 'No, I think I have everything clear in my head now.'],
            mage => [
                Mood.neutral,
                'That is good to hear, stranger.\nBring me my orb back when you have successfully made those teleports.',
            ],
            player => [Mood.neutral, 'Sure thing, boss.'],
            mage => [Mood.angry, "And don't call me 'boss'."],
        ],
    };
};

const afterwards = (player: Player): Pick<Parts<Label>, 'reward' | 'afterwards' | 'abyssStuff' | 'dangerous' | 'teleportNow'> => ({
    reward: () => {
        const asked: DialogueTree = [player => [Mood.quiz, "So... that's my end of the deal upheld.\nWhat do I get in return?"]];
        if (player.inventory.getOpenSlotCount() < ROOM_FOR_REWARD) {
            return [
                ...asked,
                mage => [
                    Mood.neutral,
                    'You do not have the free space for your reward.\nGo to the bank and free-up some space, I shall remain here until your return.',
                ],
            ];
        }
        return [
            ...asked,
            mage => [Mood.neutral, 'Indeed, a deal is always a deal.'],
            mage => [Mood.neutral, 'I offer you three things as reward for your efforts on behalf of my Lord Zamorak;'],
            mage => [
                Mood.neutral,
                'The first is knowledge.\nI offer you my collected research on the abyss.\nI also offer you 1000 points of experience in RuneCrafting for your trouble.',
            ],
            mage => [
                Mood.neutral,
                'Your second gift is convenience.\nHere, you may take this pouch I discovered amidst my research.\nYou will find it to have certain... interesting properties.',
            ],
            mage => [
                Mood.neutral,
                'Your final gift is that of movement.\nI will from now on offer you a teleport to the abyss whenever you should require it.',
            ],
            execute(() => {
                give(player, RESEARCH_NOTES);
                give(player, SMALL_POUCH);
                player.setQuestProgress(QUEST_ID, 'complete');
            }),
            player => [Mood.confused, 'Huh?\nAbyss?\nWhat are you talking about?\nYou told me that you would help me with RuneCrafting!'],
            mage => [Mood.neutral, 'And so I have done.\nRead my research notes, they may enlighten you somewhat.'],
        ];
    },
    afterwards: goTo => menu(goTo, ABYSS_QUESTIONS),
    abyssStuff: goTo => [
        player => [Mood.confused, "Uh...\nI really don't see how this talk about an 'abyss' relates to RuneCrafting in the slightest..."],
        mage => [Mood.neutral, 'My primary research responsibility was not towards the manufacture of runes, this is true.'],
        mage => [
            Mood.neutral,
            'Rather, I was investigating an error that occurred to one of our initiates in a routine teleportation experiment.',
        ],
        mage => [
            Mood.neutral,
            "My discovery was this 'abyssal' space, and as a side effect, as documented in the research notes I have given you, I discovered the existence of these 'temples' used to create runes.",
        ],
        mage => [Mood.neutral, 'Fortunate for both of us, I would say.\nAs I say, read my research notes, it should all become clear.'],
        mage => [Mood.neutral, 'My colleague inside the abyss may be of help to you as well.'],
        ...menu(goTo, others(ABYSS_QUESTIONS, 'abyssStuff')),
    ],
    dangerous: goTo => [
        player => [Mood.confused, "So...\nThis 'abyss' place...\nIs it dangerous?"],
        mage => [Mood.neutral, 'Well, the creatures there ARE particularly offensive...'],
        player => [Mood.confused, 'You mean they smell?'],
        mage => [
            Mood.neutral,
            'No, I mean they hunt and attack any visitors to their dimension on sight.\nThis is not the danger however.',
        ],
        player => [Mood.confused, "It's not?"],
        mage => [
            Mood.neutral,
            'No.\nUnfortunately the magic we have had to use to retain a portal to the abyss open and effective is derived from Lord Zamorak himself.',
        ],
        player => [Mood.confused, "And that's a bad thing somehow...?"],
        execute(() => {
            stateOf(player).warned = true;
        }),
        mage => [
            Mood.neutral,
            "Well, he has his occasional quirks.\nIn this case it means that when you enter this dimension you will be 'skulled' and your prayer will be drained.",
        ],
        mage => [Mood.neutral, 'This makes it somewhat more dangerous than other places you may be used to.'],
        player => [Mood.neutral, 'I see...'],
        mage => [Mood.neutral, 'Was there anything else you wanted?'],
        ...menu(goTo, others(ABYSS_QUESTIONS, 'dangerous')),
    ],
    teleportNow: () => [
        player => [Mood.confused, "Well, I reckon I'm prepared to go there now.\nBeam me there, or whatever it is that you do!"],
        mage => [
            Mood.neutral,
            'No, not from here.\nThe use of my Lord Zamoraks magic in this land will draw too much attention to myself.',
        ],
        mage => [Mood.neutral, "Meet me in the wilderness where you spoke to me before, and right click to find the 'teleport' option."],
        mage => [Mood.neutral, 'I trust you do not wish to have too lengthy a conversation in such a dangerous place.'],
        player => [Mood.scared, "You're right, I don't!"],
        mage => [
            Mood.neutral,
            'I should be able to improve my stock of runes thanks to your assistance locating the essence site too, so feel free to stop by if you require any specific runes.',
        ],
        player => [Mood.happy, 'Okay, thanks!'],
    ],
});

/** Where the talk begins, by the miniquest's stage. */
const openingFor = (stage: ReturnType<typeof stageOf>): Label => {
    switch (stage) {
        case 'complete':
            return 'afterwards';
        case Stage.orbDelivered:
            return 'reward';
        case Stage.scrying:
            return 'scrying';
        default:
            return 'intro';
    }
};

export const talkInVarrock: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc: VARROCK_MAGE, key: 'mage' }];
    if (wornGod(player)) {
        await dialogue(participants, [
            mage => [
                Mood.angry,
                'How dare you wear such disrespectful attire in this holy place? Remove them immediately if you wish to speak to me.',
            ],
        ]);
        return;
    }
    const parts: Parts<Label> = { ...asking(player, npc), ...agreeing(player), ...scrying(player), ...afterwards(player) };
    await converse(participants, parts, openingFor(stageOf(player)));
};
