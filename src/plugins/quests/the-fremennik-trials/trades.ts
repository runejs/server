import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import {
    TradeStep as Step,
    fremennikName,
    isFremennik,
    isUnderWay,
    owns,
    sibling,
    stateOf,
    takesOn,
    trialOf,
    update,
    wins,
} from './stages';

/**
 * Sigmund the Merchant's flower, and the thirteen who each want something of the next before they part with what the last one wants:
 * viking_sigmund.rs2 and the `_merchant` label of everybody in the chain. There by talk alone, back by what each has given.
 */
export const SIGMUND = 'rs:sigmund_the_merchant';
export const SAILOR = 'rs:sailor';

export const FLOWER = 'rs:exotic_flower';
const BALLAD = 'rs:fremennik_ballad';
const BOOTS = 'rs:sturdy_boots';
const HUNTING_MAP = 'rs:hunters_map';
const BOWSTRING = 'rs:custom_bow_string';
const FISH = 'rs:unusual_fish';
const FISHING_MAP = 'rs:sea_fishing_map';
const FORECAST = 'rs:weather_forecast';
const TOKEN = 'rs:champions_token';
const COCKTAIL = 'rs:legendary_cocktail';
const STATEMENT = 'rs:fiscal_statement';
const PROMISE = 'rs:promissory_note';
const CONTRACT = 'rs:warriors_contract';
export const GOODS = [BALLAD, BOOTS, HUNTING_MAP, BOWSTRING, FISH, FISHING_MAP, FORECAST, TOKEN, COCKTAIL, STATEMENT, PROMISE, CONTRACT];
const PROMISE_COSTS = 5000;

const stepOf = (player: Player): Step => stateOf(player).trade ?? Step.started;
const goesOn = (player: Player, trade: Step): void => update(player, { trade });
/** Whether the player is after the flower. */
const isTrading = (player: Player): boolean => trialOf(player, 'sigmund') === 'started';

/** What is looked for, by whom one has got to. */
const LOOKING_FOR: Record<Step, string> = {
    [Step.started]: "I don't suppose you have any idea where I could find a rare flower from across the sea, do you?",
    [Step.sailor]: "I don't suppose you have any idea where I could find a love ballad, do you?",
    [Step.olaf]: "I don't suppose you have any idea where I could find some custom sturdy boots, do you?",
    [Step.yrsa]: "I don't suppose you have any idea where I could find a guarantee of a reduction on sales taxes, do you?",
    [Step.brundt]: "I don't suppose you have any idea where I could find a map to unspoiled hunting grounds, do you?",
    [Step.sigli]: "I don't suppose you have any idea where I could find a finely balanced custom bowstring, do you?",
    [Step.skulgrimen]: "I don't suppose you have any idea where I could find an exotic and extremely rare fish, do you?",
    [Step.fisherman]: "I don't suppose you have any idea where I could find a map of deep sea fishing spots do you?",
    [Step.swensen]: "I don't suppose you have any idea where I could find a weather forecast from the Fremennik Seer do you?",
    [Step.peer]: "I don't suppose you have any idea where I could find a brave and powerful warrior to act as a bodyguard?",
    [Step.thorvald]: "I don't suppose you have any idea where I could find a token to allow a seat at the champions table, do you?",
    [Step.manni]: "I don't suppose you have any idea where I could find the longhall barkeeps' legendary cocktail, do you?",
    [Step.thora]: "I don't suppose you have any idea where I could find a written promise from Askeladden to stay out of the Longhall?",
};
const asks = (self: Player): DialogueTree => [player => [Mood.quiz, LOOKING_FOR[stepOf(self)]]];

interface Trader {
    takes: string;
    gives: string;
    /** What is said before the two change hands, and after. */
    onSwap: [DialogueTree, DialogueTree];
    ofWhatTheyGave: DialogueTree;
    at: Partial<Record<Step, (player: Player) => DialogueTree>>;
    otherwise: (player: Player) => DialogueTree;
}

const TRADERS: Record<string, Trader> = {
    'rs:brundt_the_chieftain': {
        takes: HUNTING_MAP,
        gives: STATEMENT,
        onSwap: [
            [player => [Mood.happy, `I got Sigli's hunting map for you.`]],
            [
                keeper => [
                    Mood.neutral,
                    `Excellent work outerlander! And so quickly, too! Here, you may take my financial report promising reduced sales taxes on all goods.`,
                ],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.neutral, `So cutting sales tax isn't going to ruin your economy here or anything?`],
            keeper => [
                Mood.neutral,
                `Not at all outerlander; now that we have Sigli's map we can increase the amount of hunts we run, and make up any shortfall that way.`,
            ],
        ],
        at: {
            [Step.thorvald]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the token to allow your seat at the champions table?`,
                ],
                keeper => [Mood.neutral, `Not really my affair, outerlander.`],
            ],
            [Step.brundt]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Ah, outerlander... if you wish to become a Fremennik you should try and pay more attention to what people tell you...`,
                ],
                keeper => [
                    Mood.neutral,
                    `Sigli the hunter is the only one who knows of such hunting grounds. Go and request his knowledge.`,
                ],
            ],
            [Step.yrsa]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `A reduction on sales taxes? Why, I am the only one in the Fremennik who may authorise such a thing. What does an outerlander want with that?`,
                ],
                player => [Mood.neutral, `Actually, it's not for me. I need to get it as part of my trials.`],
                keeper => [
                    Mood.neutral,
                    `Hmmm. Interesting. Your trials seem to be very different to those I took as a young lad. Well, I am not adverse in principle to giving a slight tax break to our shops.`,
                ],
                keeper => [
                    Mood.neutral,
                    `There will of course be a shortfall in the tribe's income, that will need to be made up for elsewhere, however.`,
                ],
                keeper => [
                    Mood.neutral,
                    `How about this. For many years Sigli has been the only one in the tribe who knows the locations of the best hunting grounds where game is easiest to catch.`,
                ],
                execute(() => goesOn(player, Step.brundt)),
                keeper => [
                    Mood.neutral,
                    `If you can persuade him to let the entire tribe know these hunting grounds, then we can increase productivity within the tribe, and any shortfall caused`,
                ],
                keeper => [
                    Mood.neutral,
                    `by lowering sales taxes will be covered. I think this is a more than fair arrangement to make, don't you?`,
                ],
                player => [Mood.neutral, `Yeah, that sounds very fair.`],
                keeper => [
                    Mood.neutral,
                    `Speak to Sigli then, and you may have my promise to reduce our sales taxes. And best of luck with the rest of your trials.`,
                ],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `Not really my affair, outerlander.`]],
    },
    'rs:olaf_the_bard': {
        takes: BOOTS,
        gives: BALLAD,
        onSwap: [
            [
                player => [Mood.neutral, `Hello Olaf. Do you have a beautiful love song written for me?`],
                keeper => [
                    Mood.neutral,
                    `That depends outerlander... Do you have some new boots for me? My feet get so tired roaming the land...`,
                ],
                player => [Mood.neutral, `As a matter of fact - I do!`],
            ],
            [
                keeper => [
                    Mood.neutral,
                    `Oh! Superb! Those are great! They're just what I was looking for! Here, take this song with my compliments! It is one of my finest works yet!`,
                ],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.confused, `So you think this song is pretty good then?`],
            keeper => [
                Mood.neutral,
                `Ahhh.... outerlander... it is the most beautiful romantic ballad I have ever been inspired to write...`,
            ],
            keeper => [Mood.neutral, `Only a woman with a heart of icy stone could fail to be moved by its beauty!`],
            player => [Mood.happy, `Thanks! That sounds perfect!`],
        ],
        at: {
            [Step.thorvald]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the token to allow your seat at the champions table?`,
                ],
                keeper => [Mood.neutral, `I'm sorry, no I don't.`],
            ],
            [Step.olaf]: player => [
                ...asks(player),
                keeper => [Mood.neutral, `I'm sorry outerlander... If I did, I would not trouble you to go and find them for me, would I?`],
            ],
            [Step.sailor]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Well, as official Fremennik bard, it falls within my remit to compose all music for the tribe. I am fully versed in all the various types of romantic music.`,
                ],
                player => [Mood.neutral, `Great! Can you write me one then?`],
                keeper => [
                    Mood.neutral,
                    `Well... normally I would be thrilled at the chance to show my skill as a poet in composing a seductively romantic ballad...`,
                ],
                player => [Mood.sad, `let me guess; here comes the 'but'.`],
                keeper => [Mood.neutral, `...but unfortunately I cannot concentrate fully upon my work recently.`],
                player => [Mood.quiz, `Why is that then?`],
                keeper => [
                    Mood.neutral,
                    `It is these old worn out shoes of mine... As a bard I am expected to wander the lands, singing of the glorious battles of our warriors.`,
                ],
                execute(() => goesOn(player, Step.olaf)),
                keeper => [
                    Mood.neutral,
                    `If you can find me a pair of sturdy boots to replace these old worn out ones of mine, I will be happy to spend the time on composing you a romantic ballad.`,
                ],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I'm sorry, no I don't.`]],
    },
    'rs:thorvald_the_warrior': {
        takes: TOKEN,
        gives: CONTRACT,
        onSwap: [
            [
                player => [Mood.neutral, `I would like your contract to offer your services as a bodyguard.`],
                keeper => [
                    Mood.neutral,
                    `Oh you would, would you outerlander? I have already told you, I will not demean myself with such a baby sitting job until I can sit in the Longhall with pride.`,
                ],
                player => [Mood.happy, `It's a good thing I have the Champions' Token right here then, isn't it?`],
                keeper => [
                    Mood.neutral,
                    `Ah... well this is a different matter. With that token I can claim my rightful place as a champion in the Long hall!`,
                ],
                keeper => [
                    Mood.neutral,
                    `Here outerlander, I can suffer the indignity of playing babysitter if it means that I can then revel with my warrior equals in the Long Hall afterwards!`,
                ],
            ],
            [keeper => [Mood.neutral, `Here outerlander, take this contract; I will fulfill it to my utmost.`]],
        ],
        ofWhatTheyGave: [
            player => [Mood.confused, `You didn't take much persuading to 'lower' yourself to a bodyguard.`],
            keeper => [
                Mood.neutral,
                `You misunderstand, outerlander. Normally I will only battle for a noble cause, but have never been recognised as a true champion here.`,
            ],
            keeper => [
                Mood.neutral,
                `With this Champion's token, I can stand alongside my warrior brethren in the Long Hall, and revel in the glories of past victories together!`,
            ],
        ],
        at: {
            [Step.manni]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `Not in the slightest.`],
            ],
            [Step.thorvald]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the token to allow your seat at the champions table?`,
                ],
                keeper => [
                    Mood.neutral,
                    `You will need to persuade one of the revellers in the Long Hall to give up their token, and their place, in deference to my own worthiness somehow.`,
                ],
            ],
            [Step.peer]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Know you not who I am outerlander? There are none more brave or powerful than me amongst all the Fremennik!`,
                ],
                keeper => [
                    Mood.neutral,
                    `However... The role of bodyguard is below me, as a noble warrior. You might as well ask me to babysit the children!`,
                ],
                player => [Mood.quiz, `Is there no way you would do this for me?`],
                keeper => [
                    Mood.neutral,
                    `There is but one way outerlander. Since I was steeled in battle, I have dreamt of earning my place at the Champions Table in the Long Hall.`,
                ],
                keeper => [
                    Mood.neutral,
                    `It is a tradition amongst us that the bravest and strongest are honoured with a table of champions to drink and feast all that they can in our Long Hall.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Unfortunately, there are only a fixed number of places available at the table, and these places were all filled many moons ago by others.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Although my worthiness is undeniable, the only way I may take my place is if one of those already there die, or give up their place to me voluntarily.`,
                ],
                player => [Mood.neutral, `So you want me to go kill one of them off for you? Make it look like an accident?`],
                keeper => [Mood.shock, `WHAT? No, no, not at all! I am shocked you would suggest such a thing!`],
                execute(() => goesOn(player, Step.thorvald)),
                keeper => [
                    Mood.neutral,
                    `If you can persuade one of the Revellers to give up their Champions' Token to you so that I might take their place, you may have my contract as a bodyguard.`,
                ],
                player => [Mood.neutral, `Okay, I'll see what I can do.`],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `Not in the slightest.`]],
    },
    'rs:swensen_the_navigator': {
        takes: FORECAST,
        gives: FISHING_MAP,
        onSwap: [
            [
                player => [Mood.quiz, `I would like your map of fishing spots.`],
                keeper => [
                    Mood.neutral,
                    `I have already told you outerlander; I will not exchange it for anything other than a divination on the weather from our seer himself!`,
                ],
                player => [Mood.happy, `What, like this one I have here?`],
                keeper => [
                    Mood.shock,
                    `W-what...? I don't believe it! How did you...? I suppose it doesn't matter, you have my gratitude outerlander!`,
                ],
                keeper => [Mood.happy, `With this forecast I will be able to plan a safe course for our next raiding expedition!`],
            ],
            [keeper => [Mood.happy, `Here, outerlander; you may take my map of local fishing patterns with my gratitude!`]],
        ],
        ofWhatTheyGave: [
            player => [Mood.quiz, `If this map of fishing spots is so valuable, why did you give it away to me so easily?`],
            keeper => [
                Mood.neutral,
                `Hmmm? Well, firstly it will be of value to our entire clan, so I have lost nothing from giving it to you.`,
            ],
            keeper => [
                Mood.happy,
                `The other reason is of course that I have already memorised it, so I can make myself another copy whenever I want!`,
            ],
        ],
        at: {
            [Step.thora]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [Mood.neutral, `Er... from Askeladden, maybe?`],
            ],
            [Step.manni]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [Mood.neutral, `Uh... from the Seer perhaps?`],
            ],
            [Step.swensen]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [Mood.neutral, `Um... from the longhalls' barkeep?`],
            ],
            [Step.fisherman]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Hmmm? Why of course! As the navigator for the Fremennik I keep all of our maps secure right here.`,
                ],
                player => [Mood.happy, `Great! Can I have it?`],
                keeper => [
                    Mood.quiz,
                    `Have it? Just like that? I think not outerlander. This map shows all of the prime fishing locations nearby.`,
                ],
                keeper => [Mood.neutral, `It is very valuable to our clan. I am afraid I can not just give it away.`],
                player => [Mood.quiz, `Perhaps I can trade you something for it?`],
                execute(() => goesOn(player, Step.swensen)),
                keeper => [
                    Mood.neutral,
                    `A trade? For a map of the best fishing spots in a hundred leagues? I will trade it for no less than a weather forecast from our Seer.`,
                ],
                keeper => [
                    Mood.neutral,
                    `As a navigator, the weather is extremely important for plotting the best course. Unfortunately the Seer is always too busy to help me with a forecast.`,
                ],
                player => [Mood.quiz, `Where could I get a weather forecast from then?`],
                keeper => [
                    Mood.neutral,
                    `I just told you: from the Seer. You will need to persuade him to take the time to make a forecast somehow.`,
                ],
            ],
        },
        otherwise: player => [
            keeper => [Mood.neutral, `Greetings outerlander.`],
            ...asks(player),
            keeper => [Mood.neutral, `I am afraid not outerlander.`],
        ],
    },
    'rs:sigli_the_huntsman': {
        takes: BOWSTRING,
        gives: HUNTING_MAP,
        onSwap: [
            [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                player => [Mood.neutral, `Here. I have your bowstring. Give me your map to the hunting grounds.`],
            ],
            [
                keeper => [
                    Mood.neutral,
                    `Well met, outerlander. I see some hunting potential within you. Here, take my map, I was getting too dependent on it for my skill anyway.`,
                ],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.quiz, `So you really don't mind giving this away to me?`],
            keeper => [
                Mood.neutral,
                `No outerlander... it is hard to explain. That map makes my role as huntsman too easy. I fear my skills are becoming dulled. Now I must track my prey once more.`,
            ],
            keeper => [Mood.neutral, `To begin again from scratch... I feel this may keep me sharp.`],
        ],
        at: {
            [Step.thora]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `Did you even ASK Askeladden?`],
            ],
            [Step.manni]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `Did you even ASK the barkeep?`],
            ],
            [Step.swensen]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [Mood.neutral, `Did you even ASK the Seer?`],
            ],
            [Step.sigli]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [Mood.quiz, `If I knew I would not have asked you to go and get me one, now would I?`],
            ],
            [Step.brundt]: player => [
                keeper => [Mood.neutral, `Greetings outerlander.`],
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Well, of course I do. I wouldn't be much of a huntsman if I didn't know where to find my prey now, would I outerlander?`,
                ],
                player => [Mood.neutral, `No, I guess not. So can I have it?`],
                keeper => [
                    Mood.neutral,
                    `Directions to my hunting grounds could mean the end of my livelihood. The only way I would be prepared to give them up would be...`,
                ],
                player => [Mood.quiz, `What? Power? Money? Women? Wine?`],
                execute(() => goesOn(player, Step.sigli)),
                keeper => [
                    Mood.neutral,
                    `...a new string for my hunting bow. Not just any bowstring; I need a custom bowstring, balanced for my bow precisely to keep my hunt competitive.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Only in this way would I allow the knowledge of my hunting grounds to be passed on to strangers.`,
                ],
                player => [Mood.quiz, `So where would I get that?`],
                keeper => [
                    Mood.neutral,
                    `I have no idea. But then again, I'm happy with my old bowstring and being the only person who knows where my hunting ground is.`,
                ],
            ],
        },
        otherwise: player => [
            keeper => [Mood.neutral, `Greetings outerlander.`],
            ...asks(player),
            keeper => [Mood.neutral, `No idea at all outerlander.`],
        ],
    },
    'rs:manni_the_reveller': {
        takes: COCKTAIL,
        gives: TOKEN,
        onSwap: [
            [
                player => [Mood.neutral, `Hey. I got your cocktail for you.`],
                keeper => [
                    Mood.neutral,
                    `...It is true! The legendary cocktail! I have waited for this day ever since I first started drinking!`,
                ],
            ],
            [
                keeper => [
                    Mood.neutral,
                    `Here outerlander, you may take my token. I will happily give up my place at the longhalls table of champions just for a taste of this exquisite beverage!`,
                ],
                player => [Mood.neutral, `It's just a drink...`],
                keeper => [
                    Mood.neutral,
                    `No, it is an artform. A drink such as this should be appreciated, and admired. It is like a fine painting, or a tasteful sculpture.`,
                ],
                keeper => [
                    Mood.neutral,
                    `If what I hear is true, then all other drinks become like unpalatable water in comparison to this!`,
                ],
                player => [Mood.happy, `I guess you're happy with the trade then!`],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.quiz, `So it doesn't bother you at all that you just gave up your place here for one drink?`],
            keeper => [
                Mood.happy,
                `Ah, but it was not just any drink... It was the finest cocktail ever created! Now that I have tasted it, I need never drink again, for my tastebuds will never be so excited!`,
            ],
            player => [Mood.quiz, `So it was nice?`],
            keeper => [Mood.happy, `It was... exquisite!`],
            player => [Mood.quiz, `What did it taste of, then?`],
            keeper => [Mood.happy, `Mostly tomato juice.`],
        ],
        at: {
            [Step.thora]: player => [
                ...asks(player),
                keeper => [Mood.confused, `Uh... call it a crazy hunch, but did you even try asking Askeladden about that?`],
            ],
            [Step.manni]: player => [
                ...asks(player),
                keeper => [Mood.confused, `Uh... yes, the longhall barkeep has it. So could you get me my drink now please?`],
            ],
            [Step.thorvald]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `As a matter of fact, I do. I have one right here. I earnt my place here at the longhall for surviving over 5000 battles and raiding parties.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Due to my contribution to the tribe, I am now permitted to spend my days here in the longhall listening to the epic tales of the bard, and drinking beer.`,
                ],
                player => [Mood.happy, `Cool. That sounds pretty sweet! So I guess you don't want to give it away?`],
                keeper => [
                    Mood.sad,
                    `I think it sounds better than it actually is outerlander. I miss my glory days of combat on the battlefield. And to tell you the truth, the beer here isn't great, and the bards' music is lousy.`,
                ],
                keeper => [
                    Mood.neutral,
                    `I would happily give up my token if it were not for the one thing that keeps me here. Our barkeep is one of the best in the world, and has worked in taverns across the land.`,
                ],
                keeper => [
                    Mood.neutral,
                    `When she was younger, she experimented a lot with her drinks, and invented a cocktail so alcoholic and tasty that it has become something of a legend to all who enjoy a drink.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Unfortunately, she decided that cocktails were not a suitable drink for Fremennik warriors, and vowed to never again make it.`,
                ],
                execute(() => goesOn(player, Step.manni)),
                keeper => [
                    Mood.neutral,
                    `I have been here every day since she returned, hoping that someday she might change her mind and I might try this legendary cocktail for myself. Alas, it has never come to pass...`,
                ],
                keeper => [
                    Mood.neutral,
                    `If you can persuade her to make me her legendary cocktail, I will be happy to never let another drop of alcohol pass my lips, and will give you my champions token.`,
                ],
                player => [Mood.quiz, `That's all?`],
                keeper => [Mood.neutral, `That's all.`],
            ],
            [Step.peer]: player => [...asks(player), keeper => [Mood.neutral, `Thorvald is pretty handy with a sword...`]],
            [Step.swensen]: player => [...asks(player), keeper => [Mood.neutral, `Did you even ask the seer?`]],
            [Step.skulgrimen]: player => [...asks(player), keeper => [Mood.neutral, `I'd try at the fish stalls if I were you.`]],
            [Step.brundt]: player => [...asks(player), keeper => [Mood.neutral, `Did you talk to the hunter?`]],
            [Step.yrsa]: player => [...asks(player), keeper => [Mood.neutral, `The chief would know about that.`]],
            [Step.olaf]: player => [...asks(player), keeper => [Mood.neutral, `Did you try the clothes shop?`]],
            [Step.sailor]: player => [...asks(player), keeper => [Mood.neutral, `Did you try speaking to the bard?`]],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I have not the first idea about that.`]],
    },
    'rs:peer_the_seer': {
        takes: CONTRACT,
        gives: FORECAST,
        onSwap: [
            [
                player => [Mood.quiz, `Can I have a weather forecast now please?`],
                keeper => [
                    Mood.neutral,
                    `I have already told you outerlander; You may have a reading from me when I have a signed contract from a warrior guaranteeing my protection.`,
                ],
                player => [Mood.happy, `Yeah, I know; I have one right here from Thorvald.`],
            ],
            [
                keeper => [
                    Mood.shock,
                    `You have not only persuaded one of the Fremennik to act as a servant to me, but you have enlisted the aid of mighty Thorvald himself???`,
                ],
                keeper => [
                    Mood.happy,
                    `You may take this forecast with my blessing outerlander. You have offered me the greatest security I can imagine.`,
                ],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.quiz, `So, about this forecast...`],
            keeper => [Mood.neutral, `Yes, outerlander?`],
            player => [
                Mood.neutral,
                `I still don't know why you didn't just let me have one anyway in the first place. Surely it means nothing to you?`,
            ],
            keeper => [
                Mood.neutral,
                `That is not true, outerlander. Although I see glimpses of the future all of the time, using my powers brings the attention of the gods to me.`,
            ],
            keeper => [
                Mood.neutral,
                `Some of the gods are spiteful and cruel, and I fear if I use my powers too much then I will meet with unpredictable accidents. This is why I needed protection.`,
            ],
            player => [Mood.confused, `Okay... I... think I understand...`],
        ],
        at: {
            [Step.manni]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `I'm afraid not, outerlander.`],
            ],
            [Step.thorvald]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the token to allow your seat at the champions table?`,
                ],
                keeper => [Mood.neutral, `I'm afraid not, outerlander.`],
            ],
            [Step.peer]: player => [
                ...asks(player),
                keeper => [Mood.neutral, `If I did, then I would simply have asked them myself now, wouldn't I, outerlander?`],
            ],
            [Step.swensen]: player => [
                ...asks(player),
                keeper => [Mood.confused, `Er.... Yes, because I AM the Fremennik Seer.`],
                player => [Mood.quiz, `Can I have a weather forecast then please?`],
                keeper => [
                    Mood.neutral,
                    `You require a divination of the weather? This is a simple matter for me, but I will require something in return from you for this small service.`,
                ],
                player => [Mood.sad, `I knew you were going to say that...`],
                execute(() => goesOn(player, Step.peer)),
                keeper => [
                    Mood.neutral,
                    `Do not fret, outerlander; it is a fairly simple matter. I require a bodyguard for protection. Find someone willing to offer me this service.`,
                ],
                player => [Mood.quiz, `That's all?`],
                keeper => [Mood.neutral, `That is all.`],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I'm afraid not, outerlander.`]],
    },
    'rs:thora_the_barkeep': {
        takes: PROMISE,
        gives: COCKTAIL,
        onSwap: [
            [
                player => [Mood.happy, `Hi! Can I please have one of your legendary cocktails now?`],
                keeper => [
                    Mood.shock,
                    `What?!?! I can't believe you... Let me look at that... Askeladden would NEVER... Gosh. It looks legitimate.`,
                ],
            ],
            [
                keeper => [
                    Mood.happy,
                    `Here you go, on the house! You have made my life SO much easier! Knowing that little monster won't be bugging me in here all the time anymore!`,
                ],
                keeper => [
                    Mood.neutral,
                    `That little weasel will have to abide by this written promise that Askeladden can never ever enter the Longhall again! He can't get round this one!`,
                ],
                player => [Mood.shifty, `Uh... yeah... yeah, you probably won't see someone called Askeladden coming in here...`],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.happy, `Thanks for making me this cocktail. Why don't you make them anymore normally?`],
            keeper => [
                Mood.sad,
                `Ah... when I gave up my travels across the world many years back, to return to my expected role as longhall barkeep, as my mother, and her mother, were before me,`,
            ],
            keeper => [
                Mood.sad,
                `I gave up a lot of the freedom I had found in the outside world. I know it is our custom to shun outerlanders and their ways, but I didn't find them as bad as the stories say.`,
            ],
            keeper => [
                Mood.sad,
                `Sometimes I feel as though we Fremennik live in a prison that we have constructed for ourselves, and that WE are the outerlanders, out here on the edge of the world...`,
            ],
            keeper => [
                Mood.neutral,
                `When you have finished, perhaps you will come back here, and we can share a drink over tales of the outside world?`,
            ],
            player => [Mood.happy, `Thanks, I'd like that.`],
        ],
        at: {
            [Step.thora]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Well, as I say, you should talk to him about that. Knowing the little runt as I do though He'll probably do it for the cash.`,
                ],
            ],
            [Step.manni]: player => [
                ...asks(player),
                keeper => [Mood.shock, `How did you hear about that?!?!?`],
                keeper => [
                    Mood.neutral,
                    `I didn't think anybody knew about that... Well, it is true that in my younger years as a barkeep, I wandered the lands trying various alcoholic delicacies.`,
                ],
                keeper => [
                    Mood.neutral,
                    `Did you ever realise just how many different types of alcohol there are here in RuneScape? Lots!`,
                ],
                keeper => [
                    Mood.neutral,
                    `Well, anyway, I used a fusion of various drinks from all around the world to create the greatest cocktail ever made!`,
                ],
                keeper => [
                    Mood.neutral,
                    `Of course, when my wanderlust was gone, and I returned back to Rellekka to serve as barkeep here, I gave all that up.`,
                ],
                player => [Mood.quiz, `But you still remember how to make it, right?`],
                keeper => [Mood.neutral, `Of course.`],
                player => [
                    Mood.quiz,
                    `And you have all the ingredients here? I don't need to go chasing round the world for obscure ingredients to make it?`,
                ],
                keeper => [Mood.neutral, `No, I have them all here. Why?`],
                player => [Mood.quiz, `Can you make me your legendary cocktail then?`],
                keeper => [Mood.neutral, `I would rather not; it is a reminder of a life I left behind when I came back.`],
                player => [Mood.quiz, `Any way I could change your mind?`],
                keeper => [
                    Mood.neutral,
                    `You need this to become a Fremennik, right? Well, you seem okay for an outerlander, it would be a shame to see you fail. You know Askeladden?`,
                ],
                player => [Mood.quiz, `That kid outside? Sure.`],
                execute(() => goesOn(player, Step.thora)),
                keeper => [
                    Mood.neutral,
                    `He is nothing but a pest. He keeps sneaking in and stealing beer. I shudder to think what he will be like when he has passed his trial of manhood,`,
                ],
                keeper => [
                    Mood.neutral,
                    `and is allowed in here legitimately. If you can get him to sign a contract promising that he will NEVER EVER EVER darken my doorway here again, you get the drink.`,
                ],
                player => [Mood.neutral, `Any idea how I can get him to do that?`],
                keeper => [
                    Mood.neutral,
                    `Knowing that little horror, he'll probably be willing to in exchange for some cash. You should go ask him yourself though.`,
                ],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I wouldn't know about that, outerlander.`]],
    },
    'rs:yrsa': {
        takes: STATEMENT,
        gives: BOOTS,
        onSwap: [
            [
                player => [
                    Mood.happy,
                    `Hello. Can I have those boots now? Here is a written statement from Brundt outlining future tax burdens upon Fremennik merchants and shopkeepers for the year.`,
                ],
            ],
            [
                keeper => [Mood.neutral, `Certainly! Let me have a look at what he has written here, just give me a moment...`],
                keeper => [Mood.neutral, `Yes, that all appears in order. Tell Olaf to come to me next time for shoes!`],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.neutral, `Hey, these shoes look pretty comfy. Think you could make me a pair like them?`],
            keeper => [Mood.neutral, `Maybe if you pass your trial and become a full fledged member of the Fremennik...`],
        ],
        at: {
            [Step.yrsa]: player => [
                ...asks(player),
                keeper => [Mood.neutral, `Yes I do outerlander. Only the Chieftain may permit such a thing. Talk to him.`],
            ],
            [Step.olaf]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `Well, I don't usually have many shoes in stock here in my little clothes shop... I will be able to make you up a pair if you are really desperate though?`,
                ],
                player => [Mood.neutral, `They're not for me... I need them for Olaf.`],
                keeper => [
                    Mood.neutral,
                    `Oh, that foolish bard... Why didn't he just ask me to make him some? It is his stupid pride, I believe!`,
                ],
                keeper => [
                    Mood.neutral,
                    `I will tell you what I will do outerlander; I know that you must have the ear of the chieftain for him to consider you as worthy of becoming a Fremennik by trial.`,
                ],
                execute(() => goesOn(player, Step.yrsa)),
                keeper => [
                    Mood.neutral,
                    `I will make you a pair of sturdy boots for Olaf if you will persuade him to reduce the sales tax placed upon all Fremennik shopkeepers. It does nothing but hurt my business now.`,
                ],
                player => [Mood.neutral, `Okay, I will see what I can do.`],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `No... sorry, I don't.`]],
    },
    'rs:skulgrimen': {
        takes: FISH,
        gives: BOWSTRING,
        onSwap: [
            [player => [Mood.neutral, `Hi there. I got your fish, so can I have that bowstring for Sigli now?`]],
            [
                keeper => [
                    Mood.happy,
                    `Ohh... That's a nice fish. Very pleased. Here. Take the bowstring. You fulfilled agreement. only fair I do same. Good work outerlander.`,
                ],
                player => [Mood.happy, `Thanks!`],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.quiz, `So about this bowstring... was it hard to make or something?`],
            keeper => [
                Mood.neutral,
                `Not hard. Just a trick to it. Takes skill to learn, but when learnt, easy. Sigli will be happy. Finest bowstring on continent. Will suit his needs perfectly.`,
            ],
        ],
        at: {
            [Step.manni]: player => [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `I never saw anything like that in my store before.`],
            ],
            [Step.skulgrimen]: player => [
                ...asks(player),
                keeper => [Mood.shock, `What? There's another one?`],
                player => [Mood.shifty, `Er... no, it's the one for you that I'm looking for...`],
                keeper => [
                    Mood.neutral,
                    `Ah. I see. I already told you. Some guy down by the docks was bragging. Best ask there, I reckon.`,
                ],
            ],
            [Step.sigli]: player => [
                ...asks(player),
                keeper => [Mood.neutral, `Aye, I have a few in stock. What would an outerlander be wanting with equipment like that?`],
                player => [Mood.neutral, `It's for Sigli. It needs to be weighted precisely to suit his hunting bow.`],
                keeper => [
                    Mood.neutral,
                    `For Sigli eh? Well, I made his bow in the first place, so I'll be able to select the right string for you... just one small problem.`,
                ],
                player => [Mood.quiz, `What's that?`],
                keeper => [
                    Mood.neutral,
                    `This string you'll be wanting... Very rare. Take a lot of time to recreate. Not sure you have the cash for it.`,
                ],
                player => [Mood.neutral, `Then maybe you'll accept something else...?`],
                keeper => [
                    Mood.neutral,
                    `Heh. Good thinking outerlander. Well, it's true, there is more to life than just making money. Making weapons is good money, but it's not why I do it.`,
                ],
                keeper => [
                    Mood.neutral,
                    `I'll tell you what. I heard a rumour that one of the fishermen down by the docks caught some weird looking fish as they were fishing the other day.`,
                ],
                execute(() => goesOn(player, Step.skulgrimen)),
                keeper => [
                    Mood.neutral,
                    `From what I hear this fish is unique. Nobody's ever seen its like before. This intrigues me. I'd like to have it for myself. Make a good trophy.`,
                ],
                keeper => [Mood.neutral, `You get me that fish, I give you the bowstring. What do you say? We got a deal?`],
                player => [Mood.neutral, `Sounds good to me.`],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I never saw anything like that in my store before.`]],
    },
    'rs:fisherman:1302': {
        takes: FISHING_MAP,
        gives: FISH,
        onSwap: [
            [player => [Mood.neutral, `Here. I got you your map.`]],
            [
                keeper => [
                    Mood.neutral,
                    `Great work outerlander! With this, I can finally catch enough fish to make an honest living from it! Here, have the stupid rare fish.`,
                ],
            ],
        ],
        ofWhatTheyGave: [
            player => [Mood.confused, `I don't see what's so special about this so called rare fish.`],
            keeper => [Mood.neutral, `Me neither, outerlander. That is why I gave it to you.`],
        ],
        at: {
            [Step.fisherman]: player => [
                ...asks(player),
                keeper => [
                    Mood.neutral,
                    `You should pay attention when I speak! I already told you, that rip off navigator has it, and I want it!`,
                ],
            ],
            [Step.skulgrimen]: player => [
                ...asks(player),
                keeper => [Mood.neutral, `Ah, so even outerlanders have heard of my amazing catch the other day!`],
                player => [Mood.neutral, `You have it? Can I trade you something for it?`],
                execute(() => goesOn(player, Step.fisherman)),
                keeper => [
                    Mood.neutral,
                    `As exotic looking as it is, it is bad eating. I will happily trade it if you can find me the secret map of the best fishing spots that the navigator has hidden away.`,
                ],
                player => [Mood.neutral, `Is that all?`],
                keeper => [
                    Mood.neutral,
                    `Indeed it is, outerlander. The only reason I sit out here in the cold all day long is so I don't have to pay his outrageous prices.`,
                ],
                keeper => [
                    Mood.neutral,
                    `By getting me his copy of that map, I will finally be self sufficient. I might even make a profit!`,
                ],
                player => [Mood.neutral, `I'll see what I can do.`],
            ],
        },
        otherwise: player => [...asks(player), keeper => [Mood.neutral, `I never saw anything like that in my store before.`]],
    },
};

const swaps = (player: Player, { takes, gives, onSwap: [before, after] }: Trader): DialogueTree => [
    ...before,
    execute(() => {
        if (player.removeFirstItem(takes) === -1) {
            throw new Error(`${player.username} no longer has the ${takes} they traded`);
        }
        player.giveItem(gives);
    }),
    ...after,
];

const withTrader = (player: Player, who: string): DialogueTree => {
    const trader = TRADERS[who];
    // Thora alone looks first at whether they have what she gave
    const [first, then] = who === 'rs:thora_the_barkeep' ? [trader.gives, trader.takes] : [trader.takes, trader.gives];
    const held = [first, then].find(key => player.inventory.has(key));
    if (held) {
        return held === trader.takes ? swaps(player, trader) : trader.ofWhatTheyGave;
    }
    return (trader.at[stepOf(player)] ?? trader.otherwise)(player);
};

const withSailor = (player: Player): DialogueTree => {
    if (player.inventory.has(FLOWER)) {
        // Both games' of today; in no script of the time
        return [
            player => [Mood.quiz, `So tell me... who is this woman that you are trying to impress anyway?`],
            keeper => [
                Mood.neutral,
                `It's Thora, the longhall barkeep. Please don't tell her though. She's not like the rest of the Fremennik girls, she has a secret desire to see the world.`,
            ],
            keeper => [Mood.happy, `Being a sailor, I can really relate to that.`],
        ];
    }
    if (player.inventory.has(BALLAD)) {
        return [
            player => [
                Mood.neutral,
                `You'll be glad to know I have had a love song written just for you by Olaf. So can I have that flower of yours now?`,
            ],
            execute(() => {
                for (const key of [BALLAD, FLOWER]) {
                    takeItems(player, gameId(key), player.inventory.size);
                }
                player.giveItem(FLOWER);
            }),
            keeper => [
                Mood.neutral,
                `Oh. It's by Olaf? Hmm. Well, a deal's a deal. I just hope it's better than the usual rubbish he comes up with, or my chances are worse than ever.`,
            ],
        ];
    }
    switch (stepOf(player)) {
        case Step.manni:
            return [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the longhall barkeep's legendary cocktail, do you?`,
                ],
                keeper => [Mood.neutral, `Not really my affair, outerlander.`],
            ];
        case Step.thorvald:
            return [
                player => [
                    Mood.quiz,
                    `I don't suppose you have any idea where I could find the token to allow your seat at the champions table?`,
                ],
                keeper => [Mood.neutral, `Not really my affair, outerlander.`],
            ];
        case Step.sailor:
            return [
                player => [Mood.quiz, `I don't suppose you have any idea where I could find a love ballad, do you?`],
                keeper => [Mood.neutral, `Well, the only musician I know of in these parts would be that terrible bard Olaf... ask him.`],
            ];
        case Step.started:
            return [
                player => [Mood.quiz, `I don't suppose you have any idea where I could find a rare flower from across the sea, do you?`],
                keeper => [
                    Mood.neutral,
                    `Ah! Even the outerlanders have heard of my mysterious flower! I found it in a country far far away from here!`,
                ],
                player => [Mood.quiz, `Can I buy it from you?`],
                keeper => [
                    Mood.neutral,
                    `I'm afraid not, outerlander. There is a woman in this village whose heart I seek to capture, and I think giving her this strange flower might be my best bet with her.`,
                ],
                player => [Mood.neutral, `Maybe you could let me have the flower and do something else to impress her?`],
                keeper => [
                    Mood.neutral,
                    `Hmm... that is not a totally stupid idea outerlander. I know she is a lover of music, and a romantic ballad might be just the thing with which to woo her.`,
                ],
                execute(() => goesOn(player, Step.sailor)),
                keeper => [
                    Mood.neutral,
                    `Unfortunately I don't have a musical bone in my entire body, so someone else will have to write it for me.`,
                ],
                player => [Mood.neutral, `So if I can find someone to write you a romantic ballad, you will give me your flower?`],
                keeper => [Mood.neutral, `That sounds like a fair deal to me, outerlander.`],
            ];
        default:
            return [...asks(player), keeper => [Mood.neutral, `Not really my affair, outerlander.`]];
    }
};

const signsPromise = (player: Player): DialogueTree => {
    if (coinsHeld(player) < PROMISE_COSTS) {
        return [
            player => [Mood.sad, `...how embarrassing. I appear to be short...`],
            keeper => [
                Mood.quiz,
                `Trying to scam me, huh buddy? Well it won't work! You come back with the cash, or don't come back at all!`,
            ],
        ];
    }
    if (player.inventory.isFull()) {
        return [text => `Your inventory is too full to accept the written promise.`];
    }
    return [
        execute(() => {
            payCoins(player, PROMISE_COSTS);
            player.giveItem(PROMISE);
        }),
        keeper => [
            Mood.neutral,
            `Done, and done. Let me know if you got any more cash burning a hole in your pocket I can relieve you of, buddy.`,
        ],
    ];
};

const withAskeladden = (player: Player): DialogueTree => {
    if (GOODS.some(key => player.inventory.has(key))) {
        return [
            player => [Mood.quiz, `I thought you really liked the long hall?`],
            keeper => [Mood.happy, `I do!`],
            player => [Mood.quiz, `Then why did you sign this guarantee that you will never enter it again?`],
            keeper => [
                Mood.laugh,
                `Aha! It is because I am cunning! That guarantee says that Askeladden will never enter the longhall again! But when I have completed my Fremennik trials,`,
            ],
            keeper => [
                Mood.happy,
                `and passed my trial of manhood, I will be given a new name, as is our custom, and will therefore not be Askeladden anymore! That guarantee isn't worth the paper it's written on!!`,
            ],
            keeper => [Mood.happy, `You didn't think I would give up going to the longhall for only 5000 did you?`],
            player => [Mood.neutral, `Knowing you, I guess I didn't.`],
        ];
    }
    if (stepOf(player) !== Step.thora) {
        return [...asks(player), keeper => [Mood.neutral, `Nope, sorry buddy!`]];
    }
    return [
        ...asks(player),
        keeper => [Mood.shock, `What? I can't believe she asked you to get a written promise from me to stay out!`],
        player => [Mood.neutral, `Yup, she really did.`],
        keeper => [
            Mood.neutral,
            `Awwwwwww.... but the longhall is just SO MUCH FUN! I'd live there if I could! I suppose you really need that promise to help become a Fremennik, huh?`,
        ],
        player => [Mood.sad, `Yeah, I really do...`],
        keeper => [
            Mood.neutral,
            `Well I'll tell you what buddy; As it's you, I'll give you that written promise. All I ask in return for it is a measly 5000 gold. What do you say?`,
        ],
        options => [
            `Yes`,
            [player => [Mood.quiz, `That's all you want in return? Sure thing. Here you go.`], leadTo(signsPromise)],
            `No`,
            [
                player => [Mood.sad, `I don't think so... That's really quite a lot of money...`],
                keeper => [
                    Mood.neutral,
                    `Hey, suit yourself buddy. You change your mind, the bank of Askeladden is open for deposits 24 hours a day! Eh-heh-heh-heh-heh.`,
                ],
            ],
        ],
    ];
};

const ofTheirPart = (player: Player, who: string): DialogueTree =>
    who === SAILOR ? withSailor(player) : who === 'rs:askeladden' ? withAskeladden(player) : withTrader(player, who);

/** What somebody of the tribe has to say, behind the question of what one comes for if there is more than one thing: the flower, and `more` of their own. */
export const orOfTheFlower = (
    player: Player,
    who: string,
    own: DialogueTree,
    more: [] | [question: string, talk: DialogueTree] = [],
): DialogueTree =>
    isTrading(player) || more.length
        ? [
              options => [
                  ...(isTrading(player) ? [`Ask about the Merchant's trial`, [leadTo(() => ofTheirPart(player, who))]] : []),
                  `Ask about becoming a Fremennik`,
                  own,
                  ...more,
              ],
          ]
        : own;

const takesPart = (player: Player): DialogueTree => [
    keeper => [Mood.neutral, `Hello outerlander.`],
    player => [Mood.quiz, `Are you a member of the council?`],
    keeper => [Mood.happy, `That I am outerlander; it is a position that brings my family and I pride.`],
    player => [Mood.quiz, `I was wondering if I can count on your vote at the council of elders?`],
    keeper => [
        Mood.neutral,
        `You wish to become a Fremennik? I may be persuaded to swing my vote to your favour, but you will first need to do a little task for me.`,
    ],
    player => [Mood.sad, `How did I know it wouldn't be that simple for your vote?`],
    keeper => [Mood.neutral, `Calm yourself outerlander. It is but a small task really... I simply require a flower.`],
    player => [Mood.quiz, `A flower? What's the catch?`],
    keeper => [
        Mood.happy,
        `The catch? Well... it is not just any flower. Someone in this town has an extremely rare flower from a far off land that they picked up on their travels.`,
    ],
    keeper => [
        Mood.neutral,
        `I would like you to demonstrate your merchanting skills to me, by persuading them to part with it, and then give it to me for my vote.`,
    ],
    player => [Mood.neutral, `Well... I guess that doesn't sound too hard...`],
    keeper => [Mood.quiz, `Excellent! You will obtain this rare flower for me then?`],
    options => [
        `Yes`,
        [
            execute(() => {
                takesOn(player, 'sigmund');
                goesOn(player, Step.started);
            }),
            player => [
                Mood.neutral,
                `Okay. I don't think this will be too difficult. Any suggestions on where to start looking for this flower?`,
            ],
            keeper => [Mood.neutral, `Ah, well outerlander, if I knew where to start looking I would simply do it myself!`],
            player => [Mood.shock, `No help at ALL?`],
            keeper => [
                Mood.neutral,
                `We are a very insular clan, so I would not expect you to have to leave this town to find whatever you need.`,
            ],
        ],
        `No`,
        [
            player => [
                Mood.angry,
                `You know what? No. This all sounds like a lot of hassle to me, and frankly I just can't be bothered with it right now.`,
            ],
            player => [Mood.neutral, `I'll go get someone else to vote for me.`],
            keeper => [
                Mood.neutral,
                `As you wish outerlander. If you change your mind, come and see me again; I am very interested in getting my hands on that flower.`,
            ],
        ],
    ],
];

const howGoesIt = (player: Player): DialogueTree => {
    if (stepOf(player) !== Step.thora) {
        return [
            keeper => [
                Mood.quiz,
                `So... how goes it outerlander? Did you manage to obtain my flower for me yet? Or do you lack the necessary merchanting skills?`,
            ],
            player => [Mood.neutral, `I'm still working on it... Do you have any suggestion where to start looking for it?`],
            keeper => [
                Mood.neutral,
                `I suggest you ask around the other Fremennik in the town. A good merchant will find exactly what their customer needs somewhere.`,
            ],
        ];
    }
    const hasLostAll = ![FLOWER, ...GOODS].some(key => owns(player, key));
    return [
        keeper => [
            Mood.quiz,
            `So... how goes it outerlander? Did you manage to obtain my flower for me yet? Or do you lack the necessary merchanting skills?`,
        ],
        player => [Mood.neutral, `I'm working on it.`],
        ...(hasLostAll
            ? [
                  execute(() => goesOn(player, Step.started)),
                  player => [Mood.sad, `I was making some trades, but then I lost the goods...`],
                  keeper => [
                      Mood.neutral,
                      `Hmmm... well try and start again at the beginning. And try to be more careful of your wares in future.`,
                  ],
              ]
            : []),
    ];
};

const winsMerchant = (player: Player): void => {
    takeItems(player, gameId(FLOWER), player.inventory.size);
    wins(player, 'sigmund');
};

/** Spoken as a shopkeeper; `shop` opens his. */
export const ofSigmund = (player: Player, shop: DialogueTree): DialogueTree => {
    if (isFremennik(player)) {
        return [
            player => [Mood.neutral, `Hello there!`],
            keeper => [Mood.quiz, `Greetings again ${sibling(player)} ${fremennikName(player)}! What can I do for you this day?`],
            options => [
                `Can I see your wares?`,
                [player => [Mood.quiz, `Can I see your wares?`], keeper => [Mood.happy, `Certainly, ${fremennikName(player)}.`], ...shop],
                `Nothin thanks.`,
                [
                    player => [Mood.happy, `Nothing thanks.`],
                    keeper => [
                        Mood.happy,
                        `Well, feel free to stop by anytime that you wish ${fremennikName(player)}. You are always welcome here!`,
                    ],
                ],
            ],
        ];
    }
    if (!isUnderWay(player)) {
        return [
            player => [Mood.neutral, `Hello there!`],
            keeper => [
                Mood.neutral,
                `Hello outerlander. By the laws of our tribe, I am afraid I may not speak to you without the express permission of the chieftain.`,
            ],
            player => [Mood.quiz, `Where would I find him?`],
            keeper => [Mood.neutral, `In the longhall, outerlander.`],
        ];
    }
    const greeting: DialogueTree = [player => [Mood.neutral, `Hello there!`]];
    if (isTrading(player) && player.inventory.has(FLOWER)) {
        return [
            ...greeting,
            execute(() => winsMerchant(player)),
            player => [Mood.neutral, `Here's that flower you wanted.`],
            keeper => [
                Mood.shock,
                `Incredible! Your merchanting skills might even match my own! I have no choice but to recommend you to the council of elders!`,
            ],
        ];
    }
    const state = trialOf(player, 'sigmund');
    if (state === 'won') {
        return [
            ...greeting,
            keeper => [Mood.neutral, `Hello again outerlander! I am amazed once more at your apparent skill at merchanting!`],
            player => [Mood.quiz, `So I can count on your vote at the council of elders?`],
            keeper => [Mood.neutral, `Absolutely, outerlander. Your merchanting skills will be a real boon to the Fremennik.`],
        ];
    }
    return [...greeting, leadTo(state ? howGoesIt : takesPart)];
};

/** Whoever has more to say than their part in the chain: under their own name, and as `keeper` in it. */
export const bothAs = (npc: Npc, key: string): { npc: Npc; key: string }[] => [
    { npc, key },
    { npc, key: 'keeper' },
];
