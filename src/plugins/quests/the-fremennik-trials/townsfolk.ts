import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dress } from '@plugins/npcs/makeover/picker';
import { openShoes } from '@plugins/npcs/makeover/shoes';
import { shopkeeperTalk } from '@plugins/npcs/shops/shopkeeper-talk-to';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { type Voyage, setSail } from '@plugins/travel/ship';
import { CROSSING, SHIP } from '@plugins/travel/waterbirth-ship.plugin';
import { fremennikName, isFremennik, isUnderWay, sibling } from './stages';
import { SAILOR, SIGMUND, bothAs, ofSigmund, orOfTheFlower } from './trades';

/**
 * Everybody in Rellekka who gives no vote: viking_citizen.rs2, viking_market.rs2, viking_longhall_barkeep.rs2, viking_clothing_shopkeeper.rs2,
 * viking_weapon_salesman.rs2, viking_fisherman.rs2 and viking_sailor.rs2.
 */
type Talk = (player: Player) => DialogueTree;
const byStage =
    (before: Talk, underWay: Talk, after: Talk): Talk =>
    player =>
        (isFremennik(player) ? after : isUnderWay(player) ? underWay : before)(player);

const NOT_ON_THE_COUNCIL: Talk = () => [
    player => [Mood.quiz, `Hello, are you a member of the council?`],
    citizen => [Mood.neutral, `I am afraid not outerlander. Goodbye.`],
];
/** What each says to one who looks for the council; the others are not on it. */
const ON_THE_COUNCIL: Record<string, Talk> = {
    'rs:agnar': () => [
        player => [Mood.quiz, `Hello. Are you a council member?`],
        citizen => [Mood.neutral, `Could be. Who wants to know?`],
        player => [Mood.confused, `Er... I do.`],
        citizen => [Mood.neutral, `Well, yes I am. Why do you want to find a council member?`],
        player => [Mood.happy, `I would like to become a Fremennik!`],
        citizen => [
            Mood.neutral,
            `Ah, I see. And you require a majority vote at the council of elders before you will be accepted into the clan, correct?`,
        ],
        player => [Mood.happy, `That's right! So can I have your vote?`],
        citizen => [Mood.neutral, `I don't like outerlanders. The only way you will get my vote allowing you into the clan is...`],
        player => [Mood.quiz, `Yes?`],
        citizen => [
            Mood.neutral,
            `If you can pay me... One hundred thousand, million, billion, nine hundred thousand, and forty seven hundred and ninety three gold coins.`,
        ],
        player => [Mood.shock, `WHAT?!?!?! I don't have 100,000,000,000,000,000,900,470,093 coins!!!! NOBODY has that many coins!!!`],
        citizen => [Mood.neutral, `I guess you don't get my vote then, do you, outerlander?`],
    ],
    'rs:pontak': () => [
        player => [Mood.quiz, `I'm looking for a council member...`],
        citizen => [
            Mood.neutral,
            `Well, I am one. Why are you looking for council members, then? Trying to become a Fremennik, outerlander?`,
        ],
        player => [Mood.neutral, `As a matter of fact, I am!`],
        citizen => [
            Mood.neutral,
            `Hmph. You outerlanders are so arrogant. I suppose you think you can butter me up into voting for you by doing some silly little trial or something?`,
        ],
        player => [Mood.confused, `Uh... yeah, something like that...`],
        citizen => [Mood.neutral, `Well I have a trial for you then. I'll vote for you if you can bring me all of the following items;`],
        citizen => [
            Mood.neutral,
            `The Mage Gower's skull, a sleeping bag, Saradomin's wig, Zamorak's teddy bear, Guthix's climbing boots, cheese from the moon, a dodo egg and a left-handed chisel.`,
        ],
        player => [Mood.shock, `What? But... that's impossible!`],
        citizen => [
            Mood.neutral,
            `Not so arrogant now, are you outerlander? Let me clarify: you will NEVER get my vote at the council. I hate all outerlanders, ESPECIALLY you.`,
        ],
    ],
    'rs:sassilik': () => [
        player => [Mood.quiz, `Do you know any council members?`],
        citizen => [Mood.neutral, `I know that I am one.`],
        player => [Mood.happy, `Great! Can you vote for me at the council of elders for me to become a Fremennik?`],
        citizen => [Mood.neutral, `Sure. On one condition.`],
        player => [Mood.sad, `(sigh) What condition?`],
        citizen => [Mood.laugh, `Actually there is no condition! I don't want to vote for you! You seem too gullible to be a Fremennik!`],
        player => [Mood.angry, `It's kind of mean to trick me like that...`],
        citizen => [Mood.laugh, `What do I care? I am a Fremennik and you are just some stupid outerlander! You stupid outerlander!`],
    ],
    'rs:inga': () => [
        player => [
            Mood.happy,
            `Hello. I'm looking for a member of the council of elders who will support my application to become an honorary Fremennik.`,
        ],
        citizen => [Mood.neutral, `I'm a council member.`],
        player => [Mood.quiz, `So can I somehow persuade you to vote for me at the council of elders?`],
        citizen => [Mood.neutral, `No. Frankly, I don't like you.`],
        player => [Mood.angry, `But you don't even know me!`],
        citizen => [Mood.neutral, `You also smell bad. And have stupid hair. And bad breath. And you walk a bit funny.`],
        player => [Mood.angry, `I didn't come all the way up here just to be insulted!`],
        citizen => [Mood.neutral, `No, I'm quite sure you could have found plenty of people to insult you wherever your home is.`],
        player => [Mood.angry, `You know what? Forget you, you stupid barbarian! I don't need your stupid vote!`],
        citizen => [Mood.neutral, `Tch, typical outerlander rudeness. I'm glad I didn't vote for you now.`],
    ],
};
export const CITIZENS = [
    ...Object.keys(ON_THE_COUNCIL),
    'rs:borrokar',
    'rs:freidir',
    'rs:freygerd',
    'rs:jennella',
    'rs:lanzig',
    'rs:lensa',
];

const TO_ONE_OF_THEM: Talk[] = [
    player => [
        citizen => [Mood.happy, `Welcome back ${sibling(player)} ${fremennikName(player)}. It is always a pleasure to see you here!`],
    ],
    player => [citizen => [Mood.happy, `${fremennikName(player)}... It has been too long since last we met!`]],
    player => [citizen => [Mood.happy, `Always good to see you ${sibling(player)} ${fremennikName(player)}.`]],
    () => [citizen => [Mood.happy, `Hello to you, too!`]],
    player => [
        citizen => [Mood.happy, `How are you ${fremennikName(player)}? I hope all fares well with you this day!`],
        player => [Mood.happy, `I'm fine, thanks, how are you?`],
        citizen => [Mood.happy, `All is well with me also!`],
    ],
    player => [
        citizen => [Mood.happy, `Hello. Did you want something ${fremennikName(player)}?`],
        player => [Mood.neutral, `No, not really.`],
        citizen => [Mood.happy, `Well... okay then!`],
    ],
    player => [
        citizen => [Mood.happy, `My apologies ${sibling(player)} ${fremennikName(player)}! I have not time to tarry here with you!`],
        player => [Mood.neutral, `That's okay, I didn't really want anything.`],
    ],
    player => [
        citizen => [
            Mood.happy,
            `Hello again ${sibling(player)} ${fremennikName(player)}. What need you of me this day? You can always rely on my assistance!`,
        ],
        player => [Mood.happy, `Nothing thanks. I just fancied a chat.`],
        citizen => [Mood.happy, `My door is always open should you ever need my help ${fremennikName(player)}.`],
    ],
];

export const talkToCitizen: npcInteractionActionHandler = async ({ player, npc }) => {
    const talk = byStage(
        () => [citizen => [Mood.neutral, `I cannot speak to you outerlander! Talk to Brundt, the Chieftain!`]],
        ON_THE_COUNCIL[npc.key] ?? NOT_ON_THE_COUNCIL,
        self => [player => [Mood.neutral, `Hello.`], ...TO_ONE_OF_THEM[randomBetween(0, TO_ONE_OF_THEM.length - 1)](self)],
    );
    await dialogue([player, ...bothAs(npc, 'citizen')], talk(player));
};

const THORA = 'rs:thora_the_barkeep';
const YRSA = 'rs:yrsa';
const SKULGRIMEN = 'rs:skulgrimen';

const SHOES_COST = 500;
/** UNVERIFIED (FT-38): what is said to one who has picked none, Thessalia's words cut to fit. A film of it would settle it. */
const PICKED_NONE = 'You must make a selection.';
const LIKES_THEM = ['I think they suit you!', 'Hey! They look great!', 'Nice choice!', 'Good call!'];
const choosesShoes = (player: Player, yrsa: Npc): void =>
    openShoes(player, 0, async colour => {
        if (!colour) {
            player.sendMessage(PICKED_NONE);
            return;
        }
        if (coinsHeld(player) < SHOES_COST) {
            player.interfaceState.closeAllSlots();
            return;
        }
        dress(player, { feetColor: colour - 1 });
        payCoins(player, SHOES_COST);
        await dialogue(
            [player, { npc: yrsa, key: 'keeper' }],
            [keeper => [Mood.neutral, LIKES_THEM[randomBetween(0, LIKES_THEM.length - 1)]], player => [Mood.happy, `Thanks!`]],
        );
    });

export const KEEPERS = [
    shopkeeperTalk('rs:fur_trader:1316', (shop, player) =>
        isFremennik(player)
            ? [keeper => [Mood.neutral, `Welcome back ${fremennikName(player)}! Have you seen the furs I have today?`], ...shop]
            : [keeper => [Mood.neutral, `I don't sell to outerlanders.`]],
    ),
    shopkeeperTalk('rs:fish_monger', (shop, player) =>
        isFremennik(player)
            ? [keeper => [Mood.neutral, `Hello there ${fremennikName(player)}. Looking for fresh fish?`], ...shop]
            : [keeper => [Mood.neutral, `I don't sell to outerlanders.`]],
    ),
    {
        ...shopkeeperTalk(THORA, (shop, player) =>
            byStage(
                () => [
                    player => [Mood.neutral, `Hello there.`],
                    keeper => [Mood.neutral, `Hello yourself, outerlander. A little out of the way up here, aren't you?`],
                    keeper => [
                        Mood.neutral,
                        `I would love to stop and chat with you, but unfortunately we have a custom that no Fremennik may speak with the outerlanders without the permission of our chieftain.`,
                    ],
                    keeper => [
                        Mood.neutral,
                        `Don't take it personally. The Chieftain is stood just over there, his name is Brundt. I suggest you go and introduce yourself.`,
                    ],
                    keeper => [
                        Mood.neutral,
                        `You wouldn't want to go making any enemies because you weren't aware of our customs now, would you?`,
                    ],
                    player => [Mood.neutral, `No, I guess not. Thanks anyway.`],
                    // OSRS's alone
                    keeper => [
                        Mood.happy,
                        `Not a problem, outerlander. It's always nice to see a new face in the Longhall; it happens so rarely.`,
                    ],
                ],
                () =>
                    orOfTheFlower(player, THORA, [
                        player => [Mood.neutral, `Hi. Are you a member of the council?`],
                        keeper => [Mood.neutral, `I am afraid not outerlander.`],
                        player => [Mood.neutral, `Oh, okay then.`],
                    ]),
                () => [
                    keeper => [
                        Mood.neutral,
                        `Hello again ${fremennikName(player)}. I suppose you want a drink? Or are you going to try another scam with that terrible Askeladden again?`,
                    ],
                    player => [Mood.confused, `Scam? Oh... You mean his promise not to come in here anymore?`],
                    keeper => [
                        Mood.angry,
                        `Yes. Yes I do. I should never have trusted him not to come in here, even with that written promise.`,
                    ],
                    keeper => [Mood.angry, `Anyway, do you want a drink or not?`],
                    options => [
                        `Yes please`,
                        shop,
                        `No thanks`,
                        [player => [Mood.neutral, `No thanks.`], keeper => [Mood.neutral, `Okay then.`]],
                    ],
                ],
            )(player),
        ),
        // As the 435 spells hers
        options: 'talk to',
    },
    shopkeeperTalk(YRSA, (shop, player, yrsa, opens) =>
        byStage(
            () => [
                player => [Mood.neutral, `Hello!`],
                keeper => [Mood.neutral, `I'm sorry outerlander, I cannot sell you any clothes. Our customs forbid it.`],
            ],
            () =>
                orOfTheFlower(player, YRSA, [
                    player => [Mood.quiz, `Are you a member of the council of elders?`],
                    keeper => [Mood.neutral, `No, sorry, I'm not. Best look elsewhere outerlander.`],
                    player => [Mood.neutral, `Okay, thanks.`],
                ]),
            () => [
                keeper => [Mood.neutral, `Hi. You wanted to buy some clothes? Or did you want to makeover your shoes?`],
                options => [
                    `I'd like to buy some clothes`,
                    shop,
                    `I'd like to change my shoes`,
                    [
                        keeper => [
                            Mood.neutral,
                            `It costs 500 coins to change your shoe colour. Just select what colour you would like from this catalogue, and then give me the 500 gold when you've picked.`,
                        ],
                        leadTo(() =>
                            coinsHeld(player) >= SHOES_COST
                                ? opens(() => choosesShoes(player, yrsa))
                                : [
                                      player => [Mood.sad, `I don't have 500 gold on me...`],
                                      keeper => [Mood.neutral, `That's ok! Just come back when you do have it!`],
                                  ],
                        ),
                    ],
                    `Neither thanks`,
                    [player => [Mood.neutral, `Neither thanks.`], keeper => [Mood.neutral, `As you wish.`]],
                ],
            ],
        )(player),
    ),
    shopkeeperTalk(SKULGRIMEN, (shop, player) =>
        byStage(
            () => [
                player => [Mood.neutral, `Hello!`],
                keeper => [Mood.neutral, `Sorry. I can't sell weapons to outerlanders. Wouldn't be right. Against our beliefs.`],
            ],
            () =>
                orOfTheFlower(player, SKULGRIMEN, [
                    player => [Mood.quiz, `Are you a member of the council of elders?`],
                    keeper => [Mood.neutral, `No. Weapons are my speciality. Not politics.`],
                    player => [Mood.neutral, `Okay, thanks.`],
                ]),
            () => [keeper => [Mood.neutral, `Hello again ${fremennikName(player)}. Come to see what's for sale?`], ...shop],
        )(player),
    ),
    shopkeeperTalk(SIGMUND, (shop, player) => ofSigmund(player, shop)),
];

export const FISHERMAN = 'rs:fisherman:1302';
export const talkToFisherman: npcInteractionActionHandler = async ({ player, npc }) => {
    const talk = byStage(
        () => [
            player => [Mood.neutral, `Hello there.`],
            citizen => [
                Mood.neutral,
                `Don't talk to me outerlander. Anything you have to say to me, you can say to the Chieftain. Goodbye.`,
            ],
        ],
        () =>
            orOfTheFlower(player, FISHERMAN, [
                player => [Mood.quiz, `Are you a member of the Fremennik council?`],
                citizen => [Mood.quiz, `Indeed I am, outerlander. Why do you ask?`],
                player => [
                    Mood.quiz,
                    `Well, I was told by Brundt that I could be voted into the tribe as an honorary Fremennik if I could find seven members of the council of elders to vote in my favour.`,
                ],
                citizen => [Mood.neutral, `Aye, that is indeed true.`],
                player => [Mood.happy, `So can I have your vote?`],
                citizen => [
                    Mood.neutral,
                    `You can have my vote on the day the skies turn red, the waters turn pink, the rocks turn yellow and the sun turns black.`,
                ],
                player => [Mood.quiz, `Um... do you have any estimate when that is?`],
                citizen => [Mood.neutral, `I'm telling you that I will never vote for you, you stupid outerlander.`],
            ]),
        () => [
            player => [Mood.neutral, `Hello there.`],
            citizen => [
                Mood.happy,
                `Welcome back ${sibling(player)} ${fremennikName(player)}. It has been too long since last we spoke! The fish are really biting today!`,
            ],
        ],
    );
    await dialogue([player, ...bothAs(npc, 'citizen')], talk(player));
};

const TO_MISCELLANIA: Voyage = {
    ...CROSSING,
    ship: { child: SHIP, animation: 1372 },
    place: 'Miscellania',
    destination: new Position(2580, 3845, 0),
};
/** Its movement by Jagex's name, misc_shipjourney_to_rellekka: Lost City 289 has the other way's for both. */
const TO_RELLEKKA: Voyage = {
    ...CROSSING,
    ship: { child: SHIP, animation: 1373 },
    place: 'Rellekka',
    destination: new Position(2629, 3692, 0),
};
export const SAILOR_OF_MISCELLANIA = 'rs:sailor:1385';

/** The longship between Rellekka and Miscellania, for those of the tribe: misc_sailor.rs2. */
const sails =
    (voyage: Voyage): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        let isOff = false;
        await dialogue(
            [player, { npc, key: 'sailor' }],
            [
                player => [Mood.neutral, `Hello. Can I get a ride on your ship?`],
                sailor => [
                    Mood.happy,
                    `Hello again, ${sibling(player)} ${fremennikName(player)}. If you're ready to jump aboard, we're all ready to set sail with the tide!`,
                ],
                options => [
                    `Let's go!`,
                    [player => [Mood.happy, `Let's go!`], execute(() => (isOff = true))],
                    `Actually, no.`,
                    [player => [Mood.neutral, `Actually, no.`], sailor => [Mood.neutral, `Okay. Suit yourself.`]],
                ],
            ],
        );
        if (isOff) {
            await setSail(player, voyage, 'You board the longship...');
        }
    };
export const sailsHome = sails(TO_RELLEKKA);
const sailsNorth = sails(TO_MISCELLANIA);

export const talkToSailor: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (isFremennik(player)) {
        await sailsNorth(action);
        return;
    }
    const tree = isUnderWay(player)
        ? orOfTheFlower(player, SAILOR, [
              player => [Mood.neutral, `Hi. Are you a member of the council?`],
              sailor => [Mood.neutral, `Nope. I'm just a sailor.`],
              player => [Mood.neutral, `Fair enough.`],
          ])
        : [
              player => [Mood.neutral, `Hiya.`],
              sailor => [Mood.neutral, `Don't talk to me outerlander. I need to fix this longboat. Go talk to the chieftain.`],
          ];
    await dialogue([player, ...bothAs(npc, 'sailor')], tree);
};
