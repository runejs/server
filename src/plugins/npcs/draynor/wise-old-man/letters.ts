import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { type NpcInteractionActionHook, PASS } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { wrapText } from '@engine/util/strings';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { showScroll } from '@plugins/items/books/papers.plugin';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { LETTER, type Receiver, carriesLetterTo, endsFavour, favourOf } from './favours';
import { NO_SPACE, type Payer, pays } from './pay';

/**
 * The Wise Old Man's seven letters: what is in each, who gets it, and what they say to it and to what they give for it. Old School's transcripts of the letters and of the
 * seven; RuneScape's has the letters word for word the same, but for the harm a bolt does, counted tenfold since.
 *
 * UNVERIFIED (RT-9): that the letter is read on the scroll; the rewards no transcript has a word to, which come without one; "Fr", as he calls the two himself, where the
 * transcripts have "Faether" too; and the faces. A film of one of the letters would settle them.
 */
interface Correspondent {
    npcs: string;
    called: string;
    /** What he says as he gives the errand, and to "Where do I need to go?" */
    errand: string;
    way: string;
    letter: string[];
    hands: DialogueTree;
    says: Payer['says'];
    speaksFirst?: Payer['speaksFirst'];
    /** Their last word, whatever they gave. */
    ends?: DialogueTree;
}

export const CORRESPONDENTS: Record<Receiver, Correspondent> = {
    abbot: {
        npcs: 'rs:abbot_langley',
        called: 'Abbot Langley',
        errand: "I've written a letter to my old friend Abbot Langley that I'd like you to deliver.",
        way: "Walk northwards, past Draynor Manor. When you reach the Barbarian Village, go north-west until you find his Monastery. He'll be downstairs.",
        letter: [
            'To Langley, Abbot of the Monastery of Saradomin, greetings:',
            'Long has it been since out last meeting, my friend, too long. Truly we are living in tumultuous times, and the foul works of Zamorak can be seen across the lands. Indeed, I hear a whisper from the south that the power of the Terrible One has been rediscovered! But be of good cheer, my friend, for we are all in the hands of the Lord Saradomin.',
            'Until our next meeting, then,',
            '*D',
        ],
        hands: [
            giver => [Mood.neutral, 'Greetings traveller.'],
            player => [Mood.neutral, "I've got a message for you from your friend in Draynor Village."],
            giver => [Mood.happy, 'Gosh, you are very kind to bring a message to my remote monastery!'],
        ],
        says: {
            prayer: [giver => [Mood.happy, "Allow me to bestow on you Saradomin's blessings..."]],
            herbs: [giver => [Mood.happy, 'I grow a few herbs in my little cabbage patch; please take some as a sign of my gratitude.']],
        },
    },
    aereck: {
        npcs: 'rs:father_aereck',
        called: 'Fr Aereck',
        errand: 'Father Aereck in Lumbridge is sure to reward you if you take a note to him for me.',
        way: "Just head eastwards to Lumbridge. He'll be in the church.",
        letter: [
            'To Aereck, resident priest of Lumbridge, greetings:',
            'I am pleased to inform you that, following a careful search, the staff of the seminary have located your pyjamas.',
            'Before returning them to you, however, they would be very interested to know exactly how these garments came to be in the graveyard.',
            'Please pass on my regards to Urhney.',
            '*D',
        ],
        hands: [
            player => [Mood.neutral, 'The Wise Old Man of Draynor Village said you might reward me if I brought you this.'],
            giver => [Mood.shifty, 'Oh, did he?'],
        ],
        says: {
            prayer: [giver => [Mood.neutral, "Well, it's still nice of you to bring the message here. Here, I shall bless you..."]],
            seeds: [giver => [Mood.neutral, "Well, maybe you'll find a use for these seeds?"]],
            runes: [giver => [Mood.neutral, "Well, maybe you'll have a use for these?"]],
            gem: [giver => [Mood.neutral, 'I suppose gems are always acceptable rewards!']],
        },
    },
    lawrence: {
        npcs: 'rs:father_lawrence',
        called: 'Fr Lawrence',
        errand: "I hear my old friend Fr Lawrence in Varrock is drinking a bit too much. I'd like to get a letter to him about it.",
        way: 'Varrock is a fairly long way north-east of here. The church is at the eastern side of the town, near the Palace.',
        letter: [
            'To Lawrence, resident priest of Varrock, greetings:',
            'Despite our recent conversation on this matter, I hear that you are still often found in a less than sober condition. I am forced to repeat the warning I gave you at the time: if you continue to indulge yourself in this manner, the Council will have no choice but to transfer you to Entrana where you can be supervised more carefully.',
            'I trust you will heed this message.',
            '*D',
        ],
        hands: [
            player => [Mood.neutral, 'The Wise Old Man of Draynor Village sent you this message about your drinking habits!'],
            giver => [Mood.drunk, 'mssge? wha messsge?'],
            giver => [Mood.drunk, 'oh, msesesge for me.'],
            leadTo(player => [
                execute(() => player.sendMessage("Oh dear, he doesn't look like he's going to be able to read the message!")),
            ]),
        ],
        says: {
            prayer: [giver => [Mood.drunk, 'in nomine saradomini, blah blah blah...']],
            runes: [giver => [Mood.drunk, 'Whee! Mmmgic power, kazamm...']],
            coins: [giver => [Mood.drunk, 'here, hve som munny.']],
        },
    },
    priest: {
        npcs: 'rs:high_priest',
        called: 'The High Priest',
        errand: 'Could you please take a message to the High Priest of Entrana for me?',
        way: "There are some monks in Port Sarim, west of here, who will take you there so long as you're not carrying any weapons or armour.",
        letter: [
            'To the High Priest of Entrana: greetings.',
            'To respond to your recent questions about the effects of summoning the power of Saradomin, I have spent some time searching through the scrolls of Kolodion the battle mage. He records that a bolt of lightning falls from above, accompanied by a resounding crash, and the victim loses up to 20 life points; however, he believed that this could be increased by 50% should one be wearing the Cape of Saradomin and be charged when casting the spell.',
            'Fare thee well, my young friend,',
            '*D',
        ],
        hands: [
            giver => [Mood.happy, 'Many greetings. Welcome to our fair island.'],
            player => [Mood.neutral, "I've got a message for you from the Wise Old Man in Draynor Village."],
            giver => [Mood.happy, 'How kind of you to bring me a message to this remote island!'],
        ],
        says: {
            coins: [giver => [Mood.neutral, "I don't have much in the way of wealth, but I can spare you a few coins for your trouble."]],
            prayer: [giver => [Mood.happy, 'In the name of Saradomin I shall bless you...']],
            herbs: [giver => [Mood.happy, 'Here, let me give you some herbs.']],
            gem: [
                giver => [
                    Mood.happy,
                    'The beasts which dwell under this island occasionally drop gems when they die - please take this one as a sign of my gratitude.',
                ],
            ],
        },
        speaksFirst: ['gem', 'herbs'],
        ends: [giver => [Mood.happy, 'Enjoy your stay here. May it be spiritually uplifting!']],
    },
    oracle: {
        npcs: 'rs:oracle',
        called: 'The Oracle',
        errand: "I'd like to get a note up to the Oracle on Ice Mountain.",
        way: "Walk northwards, past Draynor Manor. When you reach the Barbarian Village, go north-west until you see the Ice Mountain. It'll be at the top.",
        letter: [
            'To the Oracle of Ice Mountain, greetings:',
            'My sources tell me that many adventurers are becoming confused about one of your riddles.',
            'When asked to find a BOWL that has not seen heat, a large number of adventurers assume that a POT will suffice. Of course, this has no effect, so they send complaints about you to the Council.',
            'Strength through Wisdom!',
            '*D',
        ],
        hands: [
            player => [Mood.neutral, "I've got a message for you from the Wise Old Man who lives in Draynor Village."],
            giver => [Mood.neutral, 'Many do my wisdom seek; few do their own wisdom to me send!'],
        ],
        says: { seeds: [giver => [Mood.neutral, 'New life from these shall perchance spring!']] },
    },
    reldo: {
        npcs: 'rs:reldo',
        called: 'Reldo',
        errand: 'Reldo, the librarian in Varrock Palace, wrote to me recently about something. I need you to take my reply to him.',
        way: 'The library is on the ground floor of the Palace in Varrock.',
        letter: [
            'To Reldo, librarian to the King of Varrock, greetings:',
            'I have spent many hours pondering the question you asked me in your recent letter. From the results seen so far, this new method of refining metals from their ores possesses the potential to revolutionise smithing, although I fear that the vast majority of smiths will never fully adapt to the new technique.',
            'Please keep an eye out for any documents that might be of interest to me, as always.',
            '*D',
        ],
        hands: [
            player => [Mood.neutral, 'The Wise Old Man of Draynor Village sent you this message.'],
            giver => [Mood.happy, 'Ah, I am always delighted to hear from him. You would not imagine the depths of his wisdom!'],
        ],
        says: {
            coins: [
                giver => [Mood.happy, 'King Roald has been very generous with my salary, so I can spare you some coins for your trouble.'],
            ],
            seeds: [giver => [Mood.neutral, "These little things seem to be everywhere these days! Perhaps you'd like them?"]],
            runes: [
                giver => [
                    Mood.neutral,
                    "My old friend Aubury sent me some runes in return for some books he wanted. Perhaps you'd like them?",
                ],
            ],
        },
    },
    thurgo: {
        npcs: 'rs:thurgo',
        called: 'Thurgo',
        errand: "Thurgo the dwarf is from an ancient tribe. I've found some of its history that he was asking about, and I need you to deliver the information to him.",
        way: 'Go west to Port Sarim, then southwards to some cliffs. He lives on the beach there.',
        letter: [
            'To Thurgo, master blacksmith, greetings:',
            'Following your request, I have spend some time re-reading the relevant scrolls in the Library of Varrock. It appears that when your forefathers encountered that adventurer, he was on a quest to find a mysterious shield.',
            "Many thanks for the recipe you sent me; I shall certainly try this 'redberry pie' of which you speak so highly.",
            'Regards,',
            '*D',
        ],
        hands: [
            player => [Mood.neutral, "The Wise Old Man says he's got the information you wanted. Here's his message."],
            giver => [
                Mood.happy,
                "Ooh, thanks. I've been hoping he'd send me that information soon, although I wouldn't mind if he'd send me a pie instead!",
            ],
        ],
        says: {
            herbs: [
                giver => [
                    Mood.neutral,
                    'Some guy died down in the hole just north of my house, and he dropped these herbs. Here, take them.',
                ],
            ],
            coins: [giver => [Mood.neutral, "Here's some cash for your time."]],
            gem: [giver => [Mood.happy, 'I found this while I was mining. Hope you like it.']],
            runes: [giver => [Mood.neutral, "Magic isn't really my thing. Here, take these."]],
        },
    },
};

/** The Oracle has words of its own for one whose pack is full. */
const noSpace = (to: Receiver): string =>
    to === 'oracle' ? "It doesn't look like you have space for your reward. Come back later when you do." : NO_SPACE;

export const deliversLetter = async (player: Player, npc: Npc, to: Receiver): Promise<void> => {
    const { called, hands, says, speaksFirst, ends = [] } = CORRESPONDENTS[to];
    const speaks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'giver' }], tree);
    if (!(await speaks(hands))) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        await speaks([giver => [Mood.neutral, noSpace(to)]]);
        return;
    }
    const isPaid = await pays(player, { npc, called, says, speaksFirst }, false, () => {
        if (!carriesLetterTo(player, to)) {
            throw new Error(`${player.username} has no letter to hand over any more`);
        }
        takeItems(player, gameId(LETTER), Number.POSITIVE_INFINITY);
        endsFavour(player);
    });
    if (isPaid && ends.length > 0) {
        await speaks(ends);
    }
};

/** Whoever comes with their letter gives it before anything else is said, Reldo's bearer from his menu (the-knights-sword/reldo.ts). */
export const letterHooks: (NpcInteractionActionHook & { type: 'npc_interaction' })[] = (Object.keys(CORRESPONDENTS) as Receiver[])
    .filter(to => to !== 'reldo')
    .map(to => ({
        type: 'npc_interaction',
        npcs: CORRESPONDENTS[to].npcs,
        options: 'talk-to',
        walkTo: true,
        first: true,
        handler: ({ player, npc }) => (carriesLetterTo(player, to) ? deliversLetter(player, npc, to) : PASS),
    }));

const SCROLL_WIDTH = 354;
const SCROLL_FONT = 495;
const SCROLL_LINES = 12;
/** A letter on the scroll's twelve lines, with a line between its paragraphs where there is room for that. */
export const onScroll = (letter: string[]): string[] => {
    const paragraphs = letter.map(paragraph => wrapText(paragraph, SCROLL_WIDTH, SCROLL_FONT));
    const lines = paragraphs.flat();
    return lines.length + letter.length - 1 <= SCROLL_LINES
        ? paragraphs.flatMap((paragraph, nth) => (nth > 0 ? ['', ...paragraph] : paragraph))
        : lines;
};

/** One kept from an errand that is over turns to ashes in the reader's hands (the OSRS wiki, Old man's message). */
export const readsLetter: itemInteractionActionHandler = ({ player }) => {
    const favour = favourOf(player);
    if (favour?.kind === 'letter') {
        showScroll(player, onScroll(CORRESPONDENTS[favour.to].letter));
        return;
    }
    if (takeItems(player, gameId(LETTER), 1) === 1) {
        giveOrDrop(player, { itemId: gameId('rs:ashes'), amount: 1 });
    }
};
