import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { turnWheel } from '@plugins/skills/crafting/spinning-wheel.plugin';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { WOOL } from './lyre';
import {
    type Ingredient,
    LyreStep,
    fremennikName,
    isFremennik,
    isUnderWay,
    lyreStep,
    owns,
    reachesStep,
    stateOf,
    trialOf,
    update,
} from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Lalli, whose golden fleece strings the lyre, and Askeladden, who has had some off him for a rock: viking_troll.rs2 and viking_askelapen.rs2. */
export const LALLI = 'rs:lalli';
export const ASKELADDEN = 'rs:askeladden';
export const PET_ROCK = 'rs:pet_rock';
export const FLEECE = 'rs:golden_fleece';
const PRICE = 1000;
const HEARS_AT_THE_POT = 5;
const HEARS_AT_HIS_CAVE = 7;

const sellsFleece = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    lalli => [Mood.neutral, `Ha! Stupid human! You no get any golden apples! Even though me much like stone soup!`],
    player => [Mood.quiz, `Can I please have some more golden wool?`],
    lalli => [Mood.neutral, `Me will sell you some golden wool, but me not sell you any golden apples!`],
    player => [Mood.quiz, `How much for the golden wool?`],
    lalli => [Mood.neutral, `Me want 1000 coins! You pay or go!`],
    options => [
        `Pay`,
        [
            leadTo(() =>
                coinsHeld(player) < PRICE
                    ? [
                          player => [Mood.sad, `I don't have that much cash on me...`],
                          lalli => [Mood.neutral, `Well stupid bad trade human don't get no wool then! Or any golden apples!`],
                      ]
                    : [
                          player => [Mood.neutral, `Is that all? Here you go!`],
                          execute(() => {
                              payCoins(player, PRICE);
                              giveOrDrop(player, { itemId: gameId(FLEECE), amount: 1 });
                          }),
                          lalli => [Mood.neutral, `Ha! Stupid human think he buy golden apples, but actually get stupid wool! Hahaha!`],
                      ],
            ),
        ],
        `Don't pay`,
        [lalli => [Mood.neutral, `You no pay, then you go! You no get any golden apples!`]],
    ],
];

const tradesFleece = (player: Player): DialogueTree => [
    lalli => [
        Mood.neutral,
        `Your soup very tasty, human! But me still not want trade golden apples for your stone. Me think pet rock get jealous.`,
    ],
    player => [Mood.angry, `I. DON'T. WANT. ANY. GOLDEN. APPLES. ALL. I. WANT. IS. A. GOLDEN. FLEECE.`],
    lalli => [
        Mood.sad,
        `Gee, sorry human, all you have do is ask, me not need you to shout. You act like you think Lalli am stupid or something...`,
    ],
    leadTo(() => {
        if (player.inventory.isFull()) {
            return [lalli => [Mood.sad, `Me would give you golden fleece if me think you have enough room in your invetinary.`]];
        }
        if (owns(player, FLEECE)) {
            return [execute(() => player.sendMessage('You already have the golden fleece.'))];
        }
        return [
            execute(() => player.giveItem(FLEECE)),
            lalli => [
                Mood.neutral,
                `Here you go. Hah! Me trick you human! All you got is worthless golden fleece! Me got very rare soup-making stone!`,
            ],
            player => [Mood.laugh, `Glad you're happy Lalli!`],
        ];
    }),
];

const showsRock = (player: Player): DialogueTree => [
    lalli => [Mood.angry, `Bah! Puny humans always try steal Lallis' golden apples! You go away now!`],
    player => [Mood.neutral, `Wait! I have something that might interest you... a pet rock!`],
    lalli => [
        Mood.neutral,
        `Hah! You think me stupid or something human? Me already got one! Me don't want lotta baby rocks either, so me don't want another one around the place!`,
    ],
    player => [Mood.sad, `Please... all I want is some of your golden wool...`],
    lalli => [
        Mood.neutral,
        `Stupid human think he can trick me into giving away some golden apples! Hah! Golden apples is all me got to eat, you not get them, no way!`,
    ],
    execute(() => reachesStep(player, LyreStep.shownRock)),
    player => [
        Mood.neutral,
        `Hmm... So you're hungry? I think I will have the perfect thing for you to eat... I just need to get myself an onion, a potato and a cabbage...`,
    ],
    text => `You have a cunning plan to trick this troll. You need your pet rock, a cabbage, a potato and an onion.`,
];

const asksForWool = (player: Player): DialogueTree => [
    lalli => [Mood.angry, `Bah! Puny humans always try steal Lallis' golden apples! You go away now!`],
    player => [
        Mood.neutral,
        `Actually, I'm not after your golden apples. I was wondering if I could have some golden wool; I need it to string a lyre.`,
    ],
    lalli => [
        Mood.angry,
        `Ha! You not fool me human! Me am smart! Other trolls so jealous of how brainy I are, they kick me out of camp and make me live down here in cave! But me have last funny!`,
    ],
    lalli => [
        Mood.neutral,
        `Me find golden apples on tree and me build wall to stop anyone who not Lalli eating lovely golden apples! Did me not tell you I are smart?`,
    ],
    player => [Mood.neutral, `Yes, yes, you are incredibly clever. Now please can I have some golden wool?`],
    lalli => [
        Mood.neutral,
        `Hum, me think you not really think I are clever. Me think you is trying trick Lalli. Me not like you as much as other human. He give me present. I give him wool.`,
    ],
    options => [
        `Other human?`,
        [
            player => [Mood.quiz, `Other human? You mean someone else has been there and you gave them wool?`],
            execute(() => reachesStep(player, LyreStep.heardLalli)),
            lalli => [
                Mood.neutral,
                `Human call itself Askeladden! It not trick Lalli, Lalli do good deal with human! Stupid human get some dumb wool, but did not get golden apples!`,
            ],
            player => [Mood.neutral, `I see... okay, well, bye!`],
        ],
        `No, honest, you're REALLY clever.`,
        [
            player => [
                Mood.neutral,
                `No, honest, you're REALLY clever. Why, I could not contemplate a mere chicanery with an advanced intellect such as you currently present.`,
            ],
            lalli => [
                Mood.quiz,
                `Grrr! Why you insult me stupid human? Me know it are because you jealous of Lalli's huge brain and you try steal apples!`,
            ],
        ],
        `Can I give you a present?`,
        [
            player => [Mood.neutral, `Can I give you a present? Or maybe exchange you something for some wool?`],
            lalli => [
                Mood.neutral,
                `Ha! You stupid human! You think you trick Lalli? Me know you want my golden apples Well! You not get them! HAHAHA!`,
            ],
            player => [Mood.confused, `Erm... okay then.`],
        ],
    ],
];

const ofLalli = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return sellsFleece(player);
    }
    const step = lyreStep(player);
    if (!isUnderWay(player) || step === undefined || trialOf(player, 'olaf') === 'won') {
        return [
            player => [Mood.neutral, `Hello there.`],
            lalli => [Mood.angry, `Bah! Puny humans always try steal Lallis' golden apples! You go away now!`],
            player => [Mood.quiz, `Uh.... okay...`],
        ];
    }
    if (step === LyreStep.madeSoup) {
        return [player => [Mood.neutral, `Hello there.`], leadTo(tradesFleece)];
    }
    if (step === LyreStep.shownRock) {
        return [
            player => [Mood.neutral, `Hello there.`],
            lalli => [Mood.angry, `Bah! Puny humans always try steal Lallis' golden apples! You go away now!`],
            lalli => [Mood.angry, `Unless you got tasty food for Lalli. Then I might trade you for it.`],
            player => [Mood.neutral, `Actually I don't...`],
            lalli => [
                Mood.neutral,
                `Hah! Me knew it! You human just try trick Lalli into giving away golden apple! Me not as stupid as you look!`,
            ],
        ];
    }
    return [player => [Mood.neutral, `Hello there.`], leadTo(player.inventory.has(PET_ROCK) ? showsRock : asksForWool)];
};

export const talkToLalli: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'lalli' }], ofLalli(player));
};

export const triesHisCave: objectInteractionActionHandler = async ({ player }) => {
    const lalli = npcNear(player, LALLI, HEARS_AT_HIS_CAVE);
    if (lalli) {
        await dialogue(
            [player, { npc: lalli, key: 'lalli' }],
            [lalli => [Mood.angry, `Hey human! You not go in my house! It where me keep all my stuff!`]],
        );
    }
};

const SOUP: Record<Ingredient, { key: string; line: string }> = {
    rock: { key: PET_ROCK, line: 'You put your pet rock into the cauldron.' },
    cabbage: { key: 'rs:cabbage', line: 'You put a cabbage into the cauldron.' },
    potato: { key: 'rs:potato', line: 'You put a potato into the cauldron.' },
    onion: { key: 'rs:onion', line: 'You put an onion into the cauldron.' },
};
const INGREDIENTS = Object.keys(SOUP) as Ingredient[];
export const POT_TAKES = INGREDIENTS.map(what => SOUP[what].key);

export const intoTheCauldron: itemOnObjectActionHandler = async ({ player, item }) => {
    const lalli = npcNear(player, LALLI, HEARS_AT_HIS_CAVE);
    const says = async (tree: DialogueTree): Promise<void> => {
        if (lalli) {
            await dialogue([player, { npc: lalli, key: 'lalli' }], tree);
        }
    };
    if (isFremennik(player)) {
        await says([
            lalli => [
                Mood.angry,
                `Hey human! You not go back on deal! Me know you stupid at trades but that stone mine now! All soup mine!`,
            ],
        ]);
        return;
    }
    if (!isUnderWay(player)) {
        await says([
            lalli => [
                Mood.angry,
                `Hey human! You not put things in Lalli's food unless Lalli ask you to! It am very impolite, even for human!`,
            ],
        ]);
        return;
    }
    const what = INGREDIENTS.find(each => gameId(SOUP[each].key) === item.itemId);
    if (!what) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    player.sendMessage(SOUP[what].line);
    takeItems(player, item.itemId, 1);
    const inThePot = [...new Set([...(stateOf(player).soup ?? []), what])];
    update(player, { soup: inThePot });
    if (inThePot.length === INGREDIENTS.length && lyreStep(player) !== undefined) {
        reachesStep(player, LyreStep.madeSoup);
    }
    if (npcNear(player, LALLI, HEARS_AT_THE_POT)) {
        await says([
            lalli => [Mood.quiz, `It am ready now?`],
            leadTo(() =>
                lyreStep(player) === LyreStep.madeSoup
                    ? [
                          player => [Mood.neutral, `Indeed it is. Try it and see.`],
                          lalli => [
                              Mood.neutral,
                              `Hmm... YUM! That are delicious! Me never know human know to make soup out of stone? It some special stone?`,
                          ],
                          player => [Mood.neutral, `Indeed it is. But I'm willing to trade it.`],
                          lalli => [Mood.neutral, `Let me think about that, me like to think.`],
                      ]
                    : [player => [Mood.neutral, `Not just yet...`]],
            ),
        ]);
    }
};

const givesRock = (player: Player): void => {
    player.giveItem(PET_ROCK);
};

const howHeGotIt = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello there. I understand you managed to get some golden wool from Lalli?`],
    askeladden => [Mood.laugh, `HAHAHA! Yeah, that Lalli... what a maroon!`],
    player => [Mood.quiz, `So how did you manage to get the wool?`],
    askeladden => [
        Mood.neutral,
        `Well, as you know, I am doing the same trials that you are as part of my test of manhood, and that troll is the only one who can get that wool.`,
    ],
    askeladden => [
        Mood.neutral,
        `You might have noticed he's kind of... messed in the head buddy! He's real paranoid about people stealing his golden apples, isn't he?`,
    ],
    player => [Mood.neutral, `Indeed he is. So how did you manage to get some golden wool from him?`],
    askeladden => [
        Mood.neutral,
        `It was easy buddy! I persuaded him he needed a pet to help him guard his apples. A pet that would never sleep! A pet that would never need food, or exercise!`,
    ],
    askeladden => [
        Mood.neutral,
        `A pet that would never need him to clean up its... well, you know, buddy. A pet that would always be loyal to him! A faithful companion for life!`,
    ],
    player => [Mood.quiz, `What pet is this then?`],
    askeladden => [Mood.laugh, `A pet ROCK!`],
    askeladden => [Mood.happy, `Man, can you believe that stupid troll traded me some of his golden wool for a worthless ROCK?`],
    askeladden => [Mood.happy, `Buddy, I hafta say; if brains were explosives, that troll wouldn't have enough to blow his nose!`],
    player => [Mood.quiz, `Do you have any spare rocks then?`],
    leadTo(() =>
        player.inventory.isFull()
            ? [askeladden => [Mood.neutral, `Sure thing buddy, but it doesn't look like you got the room to take one from me!`]]
            : [
                  execute(() => {
                      givesRock(player);
                      reachesStep(player, LyreStep.hasRock);
                  }),
                  askeladden => [
                      Mood.neutral,
                      `Sure thing buddy, although I have to say, I doubt even that troll is stupid enough to fall for the SAME trick TWICE in a row! You can try anyway though!`,
                  ],
              ],
    ),
];

const anotherRock = (player: Player): DialogueTree => {
    if (owns(player, PET_ROCK)) {
        return [
            player => [Mood.quiz, `So this is the exact same type of rock you managed to sell to Lalli as a pet?`],
            askeladden => [Mood.happy, `Yup, sure is buddy! That Lalli is stupid, even by troll standards!`],
        ];
    }
    if (player.inventory.isFull()) {
        return [text => `Your inventory is too full to accept another 'pet rock'.`];
    }
    return [
        player => [Mood.sad, `Can I have another rock? I lost mine...`],
        execute(() => givesRock(player)),
        askeladden => [
            Mood.neutral,
            `Sure thing buddy! I'd say take better care of this one, but it's just a rock! I have hundreds of them! Go wild!`,
        ],
    ];
};

const toOneOfTheTribe = (player: Player): DialogueTree => {
    const things: DialogueTree = [
        player => [Mood.quiz, `So, Askeladd- sorry, Larravak; What is there to do around here now that we are both Fremenniks?`],
        askeladden => [
            Mood.neutral,
            `I guess you could do a bit of shopping. We got fresh fish at the docks, and some armour and weapons at Skulgrimen's place.`,
        ],
        player => [Mood.neutral, `Okay, thanks.`],
    ];
    const rock: DialogueTree = [
        player => [Mood.sad, `Can I have another pet rock? I lost mine...`],
        leadTo(() =>
            player.inventory.isFull()
                ? [askeladden => [Mood.laugh, `Sure thing, but you'd better free up some space first.`]]
                : [
                      execute(() => givesRock(player)),
                      askeladden => [
                          Mood.neutral,
                          `Sure thing buddy! I'd say take better care of this one, but it's just a rock! I have hundreds of them! Go wild!`,
                      ],
                  ],
        ),
    ];
    return [
        player => [Mood.neutral, `Hello again Askeladden.`],
        askeladden => [Mood.neutral, `Hey buddy! That ain't my name no more! My new Fremennik name is Larravak! What's yours?`],
        player => [Mood.happy, `My Fremennik name is ${fremennikName(player)}.`],
        askeladden => [Mood.neutral, `Ha! Ain't as good as my name buddy! So what can I do ya for?`],
        ...(owns(player, PET_ROCK) ? things : [options => [`Ask about things to do`, things, `Ask for a new pet rock`, rock]]),
    ];
};

const ofAskeladden = (player: Player): DialogueTree => {
    if (isFremennik(player)) {
        return toOneOfTheTribe(player);
    }
    if (!isUnderWay(player)) {
        return [
            player => [Mood.neutral, `Hello there.`],
            askeladden => [Mood.neutral, `Hey there, buddy. You're an outerlander, huh? I'm not really supposed to talk to you.`],
            player => [Mood.quiz, `Why not?`],
            askeladden => [
                Mood.neutral,
                `I dunno buddy. Some stupid tradition or other. We're always told not to talk to outerlanders unless the Chieftain has allowed it.`,
            ],
            player => [Mood.neutral, `The Chieftain? Who is that?`],
            askeladden => [Mood.neutral, `His names Brundt, buddy. He's a real boring guy. You can find him in the longhall there.`],
            player => [Mood.quiz, `Can you take me to see him?`],
            askeladden => [
                Mood.neutral,
                `Sorry buddy, I'm not allowed into the Longhall. Don't worry, he's easy to spot. He's the one in the fancy helmet. Oh, and he only has one eye.`,
            ],
            player => [Mood.shock, `He's a cyclops?`],
            askeladden => [Mood.laugh, `Nah, nah, nah... He just wears an eyepatch! Well, see ya around buddy!`],
        ];
    }
    const step = lyreStep(player);
    if (step === undefined || step === LyreStep.begun || trialOf(player, 'olaf') === 'won') {
        return [
            player => [Mood.quiz, `Hi. Are you a member of the council of elders?`],
            askeladden => [
                Mood.laugh,
                `Me? On the council? Ha ha ha ha! Sorry buddy, I'm not a 'real' Fremennik yet! Let me guess, you're trying to get some council members to vote for you?`,
            ],
            player => [Mood.neutral, `That's right, to become a Fremennik.`],
            askeladden => [
                Mood.neutral,
                `You and me both buddy! We're both doing the same trials! This is my trial of manhood! How you finding it so far? Pretty easy, huh buddy?`,
            ],
            player => [Mood.neutral, `It's okay I guess...`],
            askeladden => [
                Mood.neutral,
                `Yeah, that's the spirit buddy! It's all real easy, I wouldn't worry yourself about it, you'll be quaffing beers in the longhall as a Fremennik in no time!`,
            ],
        ];
    }
    return step === LyreStep.heardLalli ? howHeGotIt(player) : anotherRock(player);
};

export const talkToAskeladden: npcInteractionActionHandler = async ({ player, npc }) => {
    const own = ofAskeladden(player);
    await dialogue([player, ...bothAs(npc, 'askeladden')], isUnderWay(player) ? orOfTheFlower(player, ASKELADDEN, own) : own);
};

const STROKES = 1333;
export const feedsRock: itemInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You try and feed the rock.');
    if (await waitsThere(player, 1)) {
        player.sendMessage("Your rock doesn't seem hungry.");
    }
};
export const strokesRock: itemInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You stroke your pet rock.');
    player.playAnimation(STROKES);
    if (await waitsThere(player, 4)) {
        player.sendMessage('Your rock seems much happier.');
    }
};
export const talksToRock: itemInteractionActionHandler = async ({ player }) => {
    if (
        await dialogue(
            [player],
            [player => [Mood.happy, `Who's a good rock then? Yes you are... You're such a good rock... ooga booga googa.`]],
        )
    ) {
        player.sendMessage('Your rock seems a little happier.');
    }
};

const SPUN_XP = 2.5;
const SPUN_TICKS = 2;
/** [oplocu,_spinning_wheel]: on any wheel that lets them. */
export const spinsFleece: itemOnObjectActionHandler = async ({ player, object }) => {
    if (player.removeFirstItem(FLEECE) === -1) {
        return;
    }
    turnWheel(player, object);
    player.giveItem(WOOL);
    player.sendMessage('You spin the fleece into some golden string.');
    player.skills.addExp('crafting', SPUN_XP);
    await waitsThere(player, SPUN_TICKS);
};
