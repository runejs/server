import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Item } from '@engine/world/items/item';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { ICONS, type Talk, box, player, tutor } from './talk';

/**
 * Phileas, the Lumbridge Guide, to whom Tutorial Island sends everybody who leaves it. The words are OSRS's before it gave him new ones
 * (the OSRS wiki's Transcript:Lumbridge Guide, rev 14761818 of October 2024, first written down in March 2020), without what is OSRS's own:
 * Veos and the swamp's mystery among the quests, the wiki, the authenticator. The server of 2009 has the greeting, the monsters and the money
 * nearly word for word, and it alone has the bank.
 *
 * UNVERIFIED (CW-121): that he said all this in October 2006. The tutors he names came on 27 September 2006, and he calls the Stronghold
 * of Security, of July 2006, an exciting new discovery; no line of his has a source of 2006. The levels from which he takes one for a
 * smith, a fisher or a fighter are ours, but for the fighter's, the server of 2009's; the faces are ours too. A film would settle it.
 */
const LEARNT = 30;
const GUIDE_BOOK = 'rs:security_book';

/** What is talked of next, until nothing is. */
type Topic = (talk: Talk) => Promise<Topic | null>;

const anythingElse = 'Is there anything else you need help with?';
const noThankYou: Topic = async talk => {
    await talk.say(player('No thank you.'));
    return null;
};
const yesPlease: Topic = async talk => {
    await talk.say(player('Yes please.'));
    return menu;
};
const somethingElse: Topic = async talk => {
    await talk.say(player("I'd like to know about something else."), tutor('Well, what would you like to know?', Mood.quiz));
    return menu;
};
const anotherQuestion: Topic = async talk => {
    await talk.say(tutor(anythingElse, Mood.quiz));
    return talk.ask([
        ['Yes please.', yesPlease],
        ['No thank you.', noThankYou],
    ]);
};
/** The same, with a way back to what they were talking of. */
const orMoreOf =
    (question: string, topic: Topic): Topic =>
    async talk => {
        await talk.say(tutor(anythingElse, Mood.quiz));
        return talk.ask([
            [question, topic],
            ["I'd like to know about something else.", somethingElse],
            ['No thank you.', noThankYou],
        ]);
    };

const QUESTS = [
    {
        quest: 'rs:cooks_assistant',
        needs: "Well, I've heard my friend the cook is in need of a spot of help. He'll be in the kitchen of this here castle. Just talk to him and he'll set you off.",
        helping: 'the cook',
    },
    {
        quest: 'rs:the_restless_ghost',
        needs: "Well, I heard that Father Aereck could use a hand. You'll find him in the church just here. Talk to him and he'll give you the details.",
        helping: 'Father Aereck',
    },
    {
        quest: 'rs:sheep_shearer',
        needs: "Well, I heard that Farmer Fred could use some help. You'll find him on the farm just north of here. Talk to him and see if he needs a hand.",
        helping: 'Farmer Fred',
    },
    {
        quest: 'rs:rune_mysteries',
        needs: 'Well, I believe the Duke of Lumbridge requires an errand running for him. You can find him upstairs in the castle. Just talk to him to get the details.',
        helping: 'the Duke',
    },
];
const NO_MORE_QUESTS =
    "I'm afraid I can't think of any more quests for you. Don't worry though, there'll be plenty more out there. You'll just need to find them.";

const anotherQuest: Topic = async talk => {
    await talk.say(player('I want another quest.'), tutor(QUESTS.find(({ quest }) => !talk.hasStarted(quest))?.needs ?? NO_MORE_QUESTS));
    return anotherQuestion;
};
const notSure: Topic = async talk => {
    await talk.say(tutor('Well if you need a reminder, try having a look at your quest journal.'));
    return anotherQuestion;
};
const imFine: Topic = async talk => {
    await talk.say(player("Actually, I'm fine."));
    return null;
};
const quests: Topic = async talk => {
    await talk.say(player('Where can I find a quest to go on?', Mood.quiz));
    const next = QUESTS.find(({ quest }) => !talk.hasDone(quest));
    if (!next || !talk.hasStarted(next.quest)) {
        await talk.say(tutor(next?.needs ?? NO_MORE_QUESTS));
        return anotherQuestion;
    }
    await talk.say(tutor(`I heard you were already helping ${next.helping}. Are you sure you need another quest?`, Mood.quiz));
    return talk.ask([
        ['I want another quest.', anotherQuest],
        ["I'm not too sure what to do.", notSure],
        ["Actually, I'm fine.", imFine],
    ]);
};

const moreOnWeapons = orMoreOf("I'd like to know more about getting weapons.", talk => aWeapon(talk));
const findAWeapon: Topic = async talk => {
    await talk.say(
        player('Where can I find a weapon?', Mood.quiz),
        tutor(
            'If you visit the combat tutors south of the general store they may be able to help you with that. Failing that there are a few cheap weapons lying around in the world. For example, you can get an iron dagger if you cross the bridge and look in the little hut where some goblins live.',
        ),
        tutor(
            "If it's not there it probably means someone else has taken it. If you wait a while a new one should appear. As you explore you may find other weapons, too.",
        ),
    );
    return moreOnWeapons;
};
const smith: Topic = async talk => {
    if (talk.level('smithing') >= LEARNT) {
        await talk.say(tutor('You already have a reasonable Smithing level, so I think you know that already.'));
        return null;
    }
    await talk.say(
        tutor(
            "You will find a helpful Smithing tutor in the west of Varrock - that's north of here. Follow the path across the river and head north.",
        ),
        box(
            ICONS.mining,
            'The minimap in the top right corner of the game screen has various icons showing the locations of things. This icon to the left shows where Mining sites are.',
        ),
        tutor(
            'I suggest you go and mine some ore; find the Mining symbol - with the guide symbol near it - in the swamp south of here. The Mining guide there can teach you how to mine ore.',
        ),
    );
    return anotherQuestion;
};
const whereToSmith: Topic = async talk => {
    await talk.say(player('Where can I smith?', Mood.quiz));
    return smith;
};
const makeAWeapon: Topic = async talk => {
    await talk.say(player('How do I make a weapon?', Mood.quiz));
    if (talk.level('smithing') >= LEARNT) {
        return smith;
    }
    await talk.say(
        tutor(
            "The Smithing skill allows you to make armour and weapons. Talk to the boy who smelts metal in the furnace, I'm sure he can help.",
        ),
    );
    return whereToSmith;
};
const buyAWeapon: Topic = async talk => {
    await talk.say(
        player('Where can I buy a weapon?', Mood.quiz),
        tutor(
            "You can get a weapon free from the combat tutors if they think you need it. Failing that, the nearest shop that would sell you something of that nature is Bob's Brilliant Axes in this very town. If you want a bigger choice I suggest you head to one of the big cities.",
        ),
        tutor(
            'If you follow the road east over the bridge and then head north you will eventually reach Varrock, where you can buy all manner of things. You can use the world map to help you find your way.',
        ),
    );
    return moreOnWeapons;
};
const aWeapon: Topic = async talk => {
    await talk.say(player('How can I get a weapon?', Mood.quiz), tutor('Well you can either make them, find them or buy them.'));
    return talk.ask([
        ['Where can I find a weapon?', findAWeapon],
        ['How do I make a weapon?', makeAWeapon],
        ['Where can I buy a weapon?', buyAWeapon],
    ]);
};
const hisStaff: Topic = async talk => {
    await talk.say(
        player('Could I get a staff like yours?', Mood.quiz),
        tutor(
            "There is no other staff like this in all the land. It's a very important staff. It shows who holds the job as the Lumbridge Guide, and that's me.",
            Mood.happy,
        ),
    );
    return moreOnWeapons;
};

const moreOnFood = orMoreOf("I'd like to know about other food.", talk => food(talk));
const cabbages: Topic = async talk => {
    await talk.say(
        player('How do I get cabbages?', Mood.quiz),
        tutor('There is a field a little distance to the north of here packed full of cabbages which are there for the picking.'),
        tutor("You could also farm your own cabbages; there's a Farming patch just south of Falador."),
    );
    return moreOnFood;
};
const fish: Topic = async talk => {
    await talk.say(player('How do I fish?', Mood.quiz));
    if (talk.level('fishing') >= LEARNT) {
        await talk.say(
            tutor('I am confused. You are already an experienced fisher. You should know the answer to that already.', Mood.confused),
        );
        return null;
    }
    await talk.say(
        tutor(
            "Fishing spots require different levels and equipment to use. To start Fishing, you'll want to talk to the Fishing tutor who can be found in the swamps south of here. He will also give you a small fishing net if you don't own one already.",
        ),
        box(
            ICONS.fishing,
            'The minimap in the top right corner of the game screen has various icons showing the locations of things. This icon to the left shows where Fishing spots are.',
        ),
        box(
            'rs:small_fishing_net',
            'You will need some Fishing equipment. At the Fishing spots to the south you can only use a small fishing net.',
        ),
        player('Where could I find one of those?', Mood.quiz),
        tutor(
            'You can get them from a Fishing shop or our Fishing Tutor south of here in the swamp. There is a Fishing shop in Port Sarim; you can find it on the world map. Port Sarim is some way to the west of here, beyond the village of Draynor.',
        ),
    );
    return moreOnFood;
};
const meat: Topic = async talk => {
    await talk.say(
        player('Where can I find meat?', Mood.quiz),
        tutor(
            'I suggest you go and kill some chickens. The roads on either side of this river eventually go past a chicken farm. When you have killed some chickens, cook them. You could either make a fire or use a range.',
        ),
        tutor("There is a range at the southern end in this town and a Cooking tutor in south Lumbridge near Bob's Brilliant Axes shop."),
        box(
            ICONS.range,
            'The minimap in the top right corner of the game screen has various icons showing the locations of things. This icon to the left shows where Cooking ranges are.',
        ),
    );
    return moreOnFood;
};
const food: Topic = async talk => {
    await talk.say(
        player('Where can I get food to heal myself?', Mood.quiz),
        tutor(
            'There are many different foods in the game such as cabbage, fish, meat and many more. Which do you wish to hear about?',
            Mood.quiz,
        ),
    );
    return talk.ask([
        ['How do I get cabbages?', cabbages],
        ['How do I fish?', fish],
        ['Where can I find meat?', meat],
    ]);
};

const betterGear: Topic = async talk => {
    await talk.say(tutor('Well, you can make them, buy them or talk to the combat tutors just west of here.'));
    return talk.ask([
        ['How do I make a weapon?', makeAWeapon],
        ['Where can I buy a weapon?', buyAWeapon],
        ['Could I get a staff like yours?', hisStaff],
    ]);
};
const killThings: Topic = async talk => {
    await talk.say(player('Okay, thanks, I will go and kill things.', Mood.happy));
    return null;
};
const otherPlayers: Topic = async talk => {
    await talk.say(
        player('Can I kill other players?', Mood.quiz),
        tutor(
            'Well, you can go to the Wilderness. That is the area for killing other players. Just keep heading north and eventually you will be bound to reach it. Be very careful, though. Player-killing is not for the unprepared.',
        ),
        tutor("I'd suggest that you leave any items you don't want to lose in the bank and take a good supply of food with you."),
    );
    return orMoreOf("I'd like to know more about combat.", beasts);
};
const beasts: Topic = async talk => {
    await talk.say(
        tutor(
            "There's lots of beasts to fight in the woods around here, especially to the west. There are certainly some goblins and spiders that are pests and could do with being cleared out. There's also a chicken farm or two up the road for some fairly easy pickings.",
        ),
        tutor(
            "Non-player characters usually appear as yellow dots on your minimap, although there are some that you won't be able to fight, such as myself. A monster's combat level is shown next to their 'Attack' option.",
        ),
        tutor(
            'If that level is coloured green it means the monster is weaker than you. If it is red, it means that the monster is tougher than you.',
        ),
        tutor(
            "Remember, you will do better if you have better armour and weapons and it's always worth carrying a bit of food to heal yourself.",
        ),
    );
    return talk.ask([
        ['Where can I get food to heal myself?', food],
        ['Where can I get better armour and weapons?', betterGear],
        ['Okay, thanks, I will go and kill things.', killThings],
        ['Can I kill other players?', otherPlayers],
    ]);
};
const onceArmed: Topic = async talk => {
    await talk.say(player('Yes, but what should I fight once I have got a weapon?', Mood.quiz));
    return beasts;
};
const isWeapon = (item: Item | null): boolean => !!item && findItem(item.itemId)?.equipmentData?.equipmentSlot === 'main_hand';
const monsters: Topic = async talk => {
    await talk.say(player('What monsters should I fight?', Mood.quiz));
    if (talk.player.skills.getCombatLevel() >= LEARNT) {
        await talk.say(
            tutor(
                "You're strong enough to work out what monsters to fight for yourself now, but the combat tutors might help you with any questions you have about the skills; they're just over there to the south of the general store.",
            ),
        );
        return menu;
    }
    if ([...talk.player.inventory.items, ...talk.player.equipment.items].some(isWeapon)) {
        return beasts;
    }
    await talk.say(tutor("It's going to be tough fighting monsters without a weapon. I suggest you find one of those first."));
    return talk.ask([
        ['How can I get a weapon?', aWeapon],
        ['Could I get a staff like yours?', hisStaff],
        ['Yes, but what should I fight once I have got a weapon?', onceArmed],
    ]);
};

const money: Topic = async talk => {
    await talk.say(
        player('Where can I make money?', Mood.quiz),
        tutor(
            'There are many ways to make money in the game. I would suggest either killing monsters or doing a trade skill such as Smithing or Fishing.',
        ),
        tutor(
            "Please don't try to get money by begging off other players. It will make you unpopular. Nobody likes a beggar. It is very irritating to have other players asking for your hard-earned cash.",
        ),
    );
    return talk.ask([
        ['Where can I smith?', whereToSmith],
        ['How do I fish?', fish],
        ['What monsters should I fight?', monsters],
    ]);
};

const moreOnSecurity = orMoreOf('Tell me more about security.', talk => security(talk));
const passwords: Topic = async talk => {
    await talk.say(
        player("I'd like to know about password security."),
        tutor(
            "Well, the first thing to remember with password security, which I can't stress enough, is to never tell your password or bank PIN to anyone, not even if they claim to be Jagex staff. Real Jagex staff will NEVER ask for your password.",
        ),
        tutor(
            'Sharing your account is a very bad idea, even if you think that you know and trust the person you are sharing with. Players have lost items and even their account this way. Sharing accounts is also against the rules.',
        ),
        player('Is there anything else to be aware of?', Mood.quiz),
        tutor(
            'Yes, also be careful where you enter your password. Be aware that fake RuneScape websites exist. These are sites that claim to give things such as item/stat upgrades, free items, beta testing and moderator applications. Jagex do not offer any of these services.',
        ),
        tutor(
            'Also be aware of trojans and keyloggers. These nasty programs can send everything you type into your computer back to the computers of malicious people, so you can lose more than just your RuneScape password in this way.',
        ),
        tutor(
            'To avoid getting these on your computer, be very wary of what you download, especially when it comes to downloading third party software. Also be very wary of email attachments and instant messenger file transfers, which can contain such things.',
        ),
        tutor(
            "Finally, remember the game doesn't censor your password or bank PIN when you type them; anyone who tells you otherwise is probably trying to steal your character or items.",
        ),
    );
    return moreOnSecurity;
};
const scams: Topic = async talk => {
    await talk.say(
        player("I'd like to know more about avoiding item scamming."),
        tutor(
            "There are many nice and helpful players in RuneScape; unfortunately, as in real life, there are some who aren't so honest. Some people may try to trick you out of your items. Try not to fall for this as Jagex policy is to never return lost items to players that have been scammed.",
        ),
        tutor(
            'Doing so just encourages users to claim they lost items they never had to gain an unfair advantage. However, people carrying out such scams will get banned as it is against the rules.',
        ),
        tutor(
            'When trading, you have a second trade confirmation screen. Always double check that you are getting the items you expect on this page as some people may try and change what they are trading at the last minute on the first trade screen.',
        ),
        tutor('Remember when you have clicked accept on the second trade screen, the trade is not reversible.'),
        tutor(
            "Try and find out from someone else what an item is before spending a lot of money on it. Not all merchants are honest about the rarity or the uses of their wares. For example, some people try to pass off spinach rolls as rare when in fact they're as common as cabbages!",
        ),
        tutor(
            'Be wary of people offering to improve your items. For example, some people will claim they can add a trim to your armour or upgrade your sword to a more powerful one. This is not possible and they are trying to steal your hard-earned equipment.',
        ),
    );
    return moreOnSecurity;
};
const moderators: Topic = async talk => {
    await talk.say(
        player("I'd like to know more about in-game moderation."),
        tutor(
            'You will, from time to time, see moderator characters in game. Remember: a real staff member will never ask for your password or any other personal information. There are two types of moderator.',
        ),
        tutor(
            'You may see Jagex staff characters in game - these can be identified by a gold crown next to their name and are the people who work in the Jagex offices. They might be from Customer Support, or they might be a tester or a programmer.',
        ),
        tutor(
            'You may also see player moderators - these can be identified by a silver crown next to their name. Player moderators are trusted players of RuneScape that help keep in-game behaviour in line with the RuneScape rules.',
        ),
        player('How do I become a player moderator?', Mood.quiz),
        tutor(
            'The only way to become a player moderator is to know and play by the rules laid down by Jagex. Report those who break the rules, help players who need it and one day you might find an invite to become a moderator in your RuneScape inbox.',
        ),
        tutor('Note that Jagex will never contact you in game or by email to become a player moderator.'),
    );
    return moreOnSecurity;
};
const stronghold: Topic = async talk => {
    await talk.say(
        player("I'd like to know about the Stronghold of Security."),
        tutor(
            'An exciting new discovery has been made in the Barbarian Village. Soon after they started mining in the middle of the village, one of the miners got caught in a cave.',
        ),
        player('Sounds painful, did he fall on his head?', Mood.quiz),
        tutor('No, but it turned out that he had discovered a place unlike any other.'),
        player('How so?', Mood.quiz),
        tutor(
            "Well an explorer went to look down there, it's full of new and exciting creatures and other surprises on top of that. It turns out this place can also help you to secure your account more effectively.",
        ),
        player('Wow, that sounds good. Where can I find the explorer to learn more?', Mood.happy),
        tutor(
            'Sadly the explorer went missing and has not been found. However, here is some information to get you started on securing your account. You can find the Barbarian Village north of Falador and west of Varrock.',
        ),
    );
    if (!talk.player.inventory.has(GUIDE_BOOK) && !talk.player.bank.has(GUIDE_BOOK)) {
        giveOrDrop(talk.player, { itemId: gameId(GUIDE_BOOK), amount: 1 });
        await talk.say(box(GUIDE_BOOK, 'The guide hands you a book.'));
    }
    return moreOnSecurity;
};
const security: Topic = async talk => {
    await talk.say(
        player("I'd like to know more about security."),
        tutor(
            'First I must warn you to take every precaution to keep your RuneScape password and PIN secure. The most important thing to remember is to never give your password to, or share your account with, anyone.',
        ),
        tutor(
            'I can also tell you about password security, avoiding item scamming and in-game moderation. I can also tell you about a place called the Stronghold of Security, where you can learn more about account security and have a bit of an adventure at the same time.',
        ),
    );
    return talk.ask([
        ["I'd like to know about password security.", passwords],
        ["I'd like to know more about avoiding item scamming.", scams],
        ["I'd like to know more about in-game moderation.", moderators],
        ["I'd like to know about the Stronghold of Security.", stronghold],
    ]);
};

const bank: Topic = async talk => {
    await talk.say(
        player('Where can I find a bank?', Mood.quiz),
        tutor("You'll find a bank upstairs in Lumbridge Castle - go right to the top!"),
    );
    return menu;
};

const menu: Topic = talk =>
    talk.ask([
        ['Where can I find a quest to go on?', quests],
        ['What monsters should I fight?', monsters],
        ['Where can I make money?', money],
        ["I'd like to know more about security.", security],
        ['Where can I find a bank?', bank],
    ]);

export const lumbridgeGuide = async (talk: Talk): Promise<void> => {
    await talk.say(
        tutor(
            'Greetings, adventurer. I am Phileas, the Lumbridge Guide. I am here to give information and directions to new players. Is there anything I can help you with?',
            Mood.happy,
        ),
    );
    let next: Topic | null = menu;
    while (next) {
        next = await next(talk);
    }
};
