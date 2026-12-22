import { gameId } from '@engine/config/item-keys';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type Talk, player, tutor } from './talk';

/**
 * Fritz the Glassblower, at Entrana's furnace, from the same update as the tutors. Jagex's Crafting page of 21 October
 * 2006 has his spare pipe "in his house to the west of the furnace" and that he buys molten glass "for the princely sum
 * of 20 coins". His lines are OSRS's (TU-2).
 */

type Topic = (talk: Talk) => Promise<void>;

const GLASS = 'rs:molten_glass';
const BUCKET = 'rs:bucket';
const COINS_FOR_A_PIECE = 20;

const seaweedAndSand = [
    tutor(
        "Glass is made from soda ash and silica. We get our soda ash by collecting seaweed from the rocks - the prevailing currents make the north-west corner of the island the best place to find it, it can also be found in your nets sometimes when you're fishing, on Karamja island or at the Piscatoris Fishing Colony in the nets there.",
    ),
    tutor(
        "To turn seaweed into soda ash, all you need to do is burn it on a fire. Feel free to use the range in my house for that; it's the one directly west of here. Next we collect sand from the sandpit that you'll also find just west of here, there are others located in Yanille and Shilo Village.",
    ),
];
const meltingAndBlowing = [
    tutor('Bring the sand and the soda ash back here and melt them together in the furnace, and there you have it - molten glass!'),
    tutor(
        "There are many things you can use the molten glass for once you have made it. Depending on how talented you are, you could try turning it into something, like a fishbowl, for example. If you'd like to try your hand at the fine art of glassblowing you can use my spare glassblowing pipe. I think I left it on the chest of drawers in my house this morning.",
    ),
    tutor('Alternatively I am always happy to buy the molten glass from you, saves me running about making it for myself.'),
    player('That sounds good. How much will you pay me?'),
    tutor(
        "Tell you what, because you've been interested in my art, I'll pay you the premium price of 20 gold pieces for each piece of molten glass you bring me",
    ),
];

const firstMeeting: Topic = async talk => {
    await talk.say(tutor('Hello adventurer, welcome to the Entrana furnace.'), tutor('Would you like me to explain my craft to you?'));
    const interested = await talk.ask([
        ["Yes please. I'd be fascinated to hear what you do.", true],
        ["No thanks, I doubt I'll ever turn my hand to glassblowing.", false],
    ]);
    if (!interested) {
        await talk.say(
            player("No thanks, I doubt I'll ever turn my hand to glassblowing."),
            tutor('Ok, suit yourself. Nobody seems to be interested in the skilled crafts these days.'),
            tutor('If you should change your mind, come back and talk to me.'),
        );
        return;
    }
    await talk.say(
        player("Yes please. I'd be fascinated to hear what you do."),
        tutor("I'm extremely pleased to hear that! I've always wanted an apprentice. Let me talk you through the secrets of glassblowing."),
        ...seaweedAndSand,
        tutor("You'll need a bucket to carry it in. Tell you what, you can have this old one of mine."),
    );
    talk.player.savedMetadata.fritzTaughtGlass = true;
    giveOrDrop(talk.player, { itemId: gameId(BUCKET), amount: 1 });
    await talk.say(...meltingAndBlowing);
};

const sell: Topic = async talk => {
    await talk.say(player('Yes.'));
    const { inventory } = talk.player;
    const pieces = (): number => inventory.findAll(gameId(GLASS)).length;
    if (pieces() === 0) {
        await talk.say(
            tutor("Umm, not much point me trying to pay you for glass you don't have, is there?"),
            player("Well, actually, if you don't mind... question then."),
            tutor("I'll make it simple for you. You bring glass, me pay shiny gold coins."),
        );
        return;
    }
    await talk.say(
        tutor("Fantastic! Let's see, for that much glass I could pay you ..."),
        tutor(`... ${pieces() * COINS_FOR_A_PIECE} gold pieces!`),
    );
    const agreed = await talk.ask([
        ["Are you mad? I've run all over the island to make this glass.", false],
        ['Sure, that sounds like a fair price.', true],
    ]);
    if (!agreed) {
        await talk.say(
            player("Are you mad? I've run all over the island to make this glass."),
            tutor('Pity. Well you can find me here if you change your mind.'),
        );
        return;
    }
    await talk.say(player('Sure, that sounds like a fair price.'), tutor('Here you are then.'));
    const slots = inventory.findAll(gameId(GLASS));
    slots.forEach(slot => talk.player.removeItem(slot));
    giveOrDrop(talk.player, { itemId: gameId('rs:coins'), amount: slots.length * COINS_FOR_A_PIECE });
    await talk.say(tutor(`Thanks very much, ${talk.player.username}. I'll buy any more that you bring.`));
};

const again: Topic = async talk => {
    await talk.say(
        player('Could you tell me how to make molten glass again, please?'),
        tutor('Well, I am very busy at the moment, but I guess I can take 5 minutes off for my favourite student.'),
        ...seaweedAndSand,
        tutor('You can use the bucket I gave you earlier.'),
    );
    if (!talk.player.inventory.has(gameId(BUCKET))) {
        await talk.say(
            player("I'm afraid I don't have that bucket with me. Could you give me another one, please?"),
            tutor("Do I look like I'm made of buckets? You'll just have to buy another from a general store."),
        );
    }
    await talk.say(...meltingAndBlowing);
};

const laterMeeting: Topic = async talk => {
    await talk.say(tutor(`Ah ${talk.player.username}, have you come to sell me some molten glass?`));
    const selling = await talk.ask([
        ['Yes', true],
        ['No', false],
    ]);
    if (selling) {
        await sell(talk);
        return;
    }
    await talk.say(
        player('No.'),
        tutor('Oh.'),
        tutor(
            "...errr, well should you get any I'm quite happy to pay for it. Remember, I'll pay you 20 gold pieces for each piece of molten glass you get for me.",
        ),
        tutor('So what did you want to talk to me about then?'),
    );
    const listens = await talk.ask([
        ['Could you tell me how to make molten glass again, please?', true],
        ["I just thought I'd drop in and say hello.", false],
    ]);
    if (listens) {
        await again(talk);
        return;
    }
    await talk.say(
        player("I just thought I'd drop in and say hello."),
        tutor(
            "Hello then. I'm afraid I don't have any time to chat though. The druids of Taverley have placed a huge order for glass vials, so I'm very busy.",
        ),
    );
};

export const glassblower: Topic = talk => (talk.player.savedMetadata.fritzTaughtGlass ? laterMeeting(talk) : firstMeeting(talk));
