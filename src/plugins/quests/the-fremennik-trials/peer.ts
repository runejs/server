import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { banksAllTheyCarry } from './banks-all';
import { fremennikName, isFremennik, isUnderWay, sibling, takesOn, trialOf, update } from './stages';
import { bothAs, orOfTheFlower } from './trades';

/** Peer the Seer, who banks what may not come along, tells futures, and has the house of riddles: viking_peer.rs2. */
export const PEER = 'rs:peer_the_seer';
export const RIDDLES = 6;

/** What the spell does, and what he says of it. */
const spell = (player: Player): DialogueTree => {
    const { banked, left } = banksAllTheyCarry(player);
    if (!left) {
        return [peer => [Mood.neutral, `The task is done. I wish you luck with your test, outerlander.`]];
    }
    const line = banked ? 'Some of your items cannot be stored in the bank.' : 'Your items cannot be stored in the bank.';
    return [execute(() => player.sendMessage(line)), peer => [Mood.sad, `I am sorry outerlander, the spell is not working.`]];
};

const offersSpell = (): DialogueTree => [
    options => [
        `Yes`,
        [player => [Mood.happy, `Yes, thank you!`], leadTo(spell)],
        `No`,
        [
            player => [Mood.angry, `No thanks. Nobody touches my stuff but me!`],
            peer => [Mood.neutral, `As you wish, outerlander.`],
            peer => [Mood.neutral, `You may attempt my little task when you have deposited your equipment in the bank.`],
        ],
    ],
];

const carriesNothing = ({ inventory, equipment }: Player): boolean => ![...inventory.items, ...equipment.items].some(item => item);

/** Of the house once more, to who has taken the test on: the way in to one with nothing about them, or the bank's spell. */
const ofTheHouse = (player: Player): DialogueTree =>
    carriesNothing(player)
        ? [
              player => [Mood.quiz, `So I just have to enter by one door of your house, and leave by the other?`],
              peer => [Mood.neutral, `That is correct outerlander. Be warned it is not as easy as it may at first sound...`],
          ]
        : ofThePack();
export const ofThePack = (): DialogueTree => [
    player => [Mood.quiz, `So I can bring nothing with me when I enter your house?`],
    peer => [
        Mood.neutral,
        `That is correct outerlander, but as I say, I can use my small skill in magic to send your items directly into your bank account from here.`,
    ],
    peer => [
        Mood.neutral,
        `You will need to manually go to the bank to withdraw them again however. Would you like me to perform this small spell upon you, outerlander?`,
    ],
    leadTo(offersSpell),
];

const forThorvald = (): DialogueTree => [
    player => [Mood.neutral, `Hello there! Thorvald tells me you can deposit my equipment directly into my bank account for me...?`],
    peer => [
        Mood.neutral,
        `That is correct outerlander, but you will need to go and retrieve your equipment from your bank account yourself, manually.`,
    ],
    peer => [
        Mood.neutral,
        `Alas, my spell is not very accurate, so it will deposit everything you have upon you into your bank, not just your armour and weapons.`,
    ],
    options => [
        `Bank your equipment`,
        [leadTo(spell)],
        `Don't bank your equipment`,
        [player => [Mood.neutral, `No thanks, I'll just go to the bank and sort my inventory out myself.`]],
    ],
];

const takesPart = (player: Player): DialogueTree => [
    peer => [Mood.neutral, `Hello outerlander. What do you want?`],
    player => [Mood.quiz, `Hello. I'm looking for members of the council of elders to vote for me to become a Fremennik.`],
    peer => [
        Mood.neutral,
        `Are you now? Well that is interesting. Usually outerlanders do not concern themselves with our ways like that.`,
    ],
    peer => [
        Mood.neutral,
        `I am one of the members of the council of elders, and should you be able to prove to me that you have something to offer my clan`,
    ],
    peer => [Mood.neutral, `I will vote in your favour at the next meeting.`],
    player => [Mood.quiz, `How can I prove that to you?`],
    peer => [Mood.neutral, `Well, I have but a simple test. This building behind me is my house. Inside I have constructed a puzzle.`],
    peer => [
        Mood.neutral,
        `As a Seer to the clan, I value intelligence very highly, so you may think of it as an intelligence test of sorts.`,
    ],
    player => [Mood.quiz, `An intelligence test? I thought barbarians were stupid!`],
    peer => [
        Mood.neutral,
        `That is the opinion that outerlanders usually hold of my people, it is true. But that is because people often confuse knowledge with wisdom.`,
    ],
    peer => [
        Mood.neutral,
        `My puzzle tests not what you know, but what you can work out. All members of our clan have been tested when they took their trials.`,
    ],
    player => [Mood.quiz, `So what exactly does this puzzle consist of, then?`],
    peer => [
        Mood.neutral,
        `Well, firstly you must enter my house with no items, weapons or armour. Then it is a simple matter of entering through one door and leaving by the other.`,
    ],
    player => [Mood.neutral, `I can't take anything in there with me?`],
    peer => [
        Mood.neutral,
        `That is correct outerlander. Everything you need to complete the puzzle you will find inside the building. Nothing more.`,
    ],
    peer => [Mood.neutral, `So what say you outerlander? You think you have the wit to earn yourself my vote?`],
    options => [
        `Yes`,
        [
            execute(() => {
                takesOn(player, 'peer');
                update(player, { riddle: randomBetween(0, RIDDLES - 1) });
            }),
            player => [Mood.neutral, `Yes, I accept your challenge. I have one small question, however...`],
            peer => [Mood.quiz, `Yes, outerlander?`],
            player => [Mood.quiz, `Well... you say I can bring nothing with me when I enter your house...`],
            peer => [Mood.quiz, `Yes, outerlander?`],
            player => [Mood.quiz, `Well.....`],
            peer => [Mood.quiz, `Yes, outerlander?`],
            player => [Mood.sad, `Where is the nearest bank?`],
            peer => [
                Mood.neutral,
                `Ah, I see your problem outerlander. The nearest bank to here is the place known to outerlanders as the Seers Village. It is some way South.`,
            ],
            peer => [Mood.neutral, `I do however have an alternative, should you wish to take it.`],
            player => [Mood.quiz, `And what is that?`],
            peer => [Mood.neutral, `I can store all the weapons, armour and items that you have upon you directly into your bank account.`],
            peer => [
                Mood.neutral,
                `This will tax what little magic I possess however, so you will have to manually travel to the bank to withdraw them again.`,
            ],
            peer => [Mood.quiz, `What say you outerlander? you wish me to do this for you?`],
            leadTo(offersSpell),
        ],
        `No`,
        [
            player => [
                Mood.neutral,
                `No, thinking about stuff isn't really my 'thing'. I'd rather go kill something. I'll find someone else to vote for me.`,
            ],
            peer => [Mood.neutral, `As you wish, outerlander.`],
        ],
    ],
];

const PREDICTIONS: [says: (what: string) => string, of: string[]][] = [
    [
        what => `Here is your prediction: The enemy called ${what} is your lucky totem this day.`,
        ['fire giant', 'ghost', 'goblin', 'green dragon', 'hobgoblin', 'lesser demon', 'moss giant', 'ogre', 'skeleton', 'zombie'],
    ],
    [
        what => `Here is your prediction: The stars tell me that you should use a ${what} in combat today.`,
        ['battleaxe', 'crossbow', 'dagger', 'javelin', 'long sword', 'mace', 'scimitar', 'short sword', 'spear', 'warhammer'],
    ],
    [
        what => `Here is your prediction: The place called ${what} will be worth your time to visit.`,
        ['Al Kharid', 'Ardougne', 'Burthorpe', 'Canifis', 'Falador', 'Karamja', 'Varrock', 'The Wilderness', 'Yanille'],
    ],
    [
        what => `Here is your prediction: You would be wise to train the skill ${what} today.`,
        ['Agility', 'Cooking', 'Crafting', 'Fishing', 'Fletching', 'Herblore', 'Mining', 'Runecrafting', 'Smithing', 'Thieving'],
    ],
    [
        what => `Here is your prediction: The colour ${what} will bring you luck this day.`,
        ['black', 'blue', 'brown', 'cyan', 'green', 'pink', 'purple', 'red', 'white', 'yellow'],
    ],
    [
        what => `Here is your prediction: You will find luck today with the number ${what}.`,
        ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
    ],
];
const oneOf = <T>(all: T[]): T => all[randomBetween(0, all.length - 1)];

const ofPeer = (player: Player): DialogueTree => {
    if (!isUnderWay(player)) {
        return [peer => [Mood.neutral, `I have no interest in talking to you just now outerlander.`]];
    }
    const state = trialOf(player, 'peer');
    const ofHisTest: DialogueTree =
        state === 'won'
            ? [
                  player => [Mood.quiz, `So you will vote for me at the council?`],
                  peer => [Mood.neutral, `Absolutely, outerlander. Your wisdom in passing my test marks you as worthy in my eyes.`],
              ]
            : [leadTo(state ? ofTheHouse : takesPart)];
    if (trialOf(player, 'thorvald') !== 'started') {
        return orOfTheFlower(player, PEER, ofHisTest);
    }
    return orOfTheFlower(player, PEER, ofHisTest, [`Ask about depositing your equipment`, [leadTo(forThorvald)]]);
};

export const talkToPeer: npcInteractionActionHandler = async ({ player, npc }) => {
    const says = (tree: DialogueTree): Promise<boolean> => dialogue([player, ...bothAs(npc, 'peer')], tree);
    if (!isFremennik(player)) {
        await says(ofPeer(player));
        return;
    }
    let wantsToKnow = false;
    await says([
        player => [Mood.happy, `Hello Peer.`],
        peer => [Mood.quiz, `Greetings to you ${sibling(player)} ${fremennikName(player)}! What brings you to see me again?`],
        options => [
            `Can you tell my future?`,
            [
                player => [Mood.quiz, `I was wondering if you could give me a reading on my future...?`],
                peer => [Mood.neutral, `Ah, you would like a prediction? I do not see that that would be so difficult... wait a moment...`],
                execute(() => (wantsToKnow = true)),
            ],
            `Nothing really.`,
            [
                player => [Mood.neutral, `Nothing really, I just stopped by to say hello.`],
                peer => [Mood.neutral, `Well, hello to you too!`],
            ],
        ],
    ]);
    if (wantsToKnow && (await waitsThere(player, 3))) {
        const [prediction, of] = oneOf(PREDICTIONS);
        await says([peer => [Mood.neutral, prediction(oneOf(of))]]);
    }
};
