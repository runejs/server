import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { plainTalk } from './plain-talk';

/**
 * People at their posts, by the OSRS wiki's transcripts but for two: the dwarves' guards at the mine (Lost City 377's mcannonguard.rs2, which
 * has another end for whoever has done Dwarf Cannon), and Lucy, who serves over the bar upstairs of Seers' Village's Party Room (its
 * partyroom_lucy.rs2, faces too; OSRS had the same words until it dropped the "sir" and "ma'am"). The others: the lookout on the roof of
 * Port Sarim's jail (Guard (Port Sarim), rev 14898704); the Black Knight Captain in his fortress (rev 15366336); Ruantun under Draynor Manor
 * (rev 15095302, and recorded where one asks for his anvil, OSRS 321 t3826 to t3832; the server of 2009 has all of it); the fighters of the
 * Bedabin camp (rev 14289177).
 *
 * UNVERIFIED (RT-1): "Cannons? Those sound expensive." and "Alright, I'll leave you alone now.", which are in both games' transcripts, so of
 * August 2007 or before, and not in the script; and their faces, which are ours.
 * UNVERIFIED (CW-122): that the lookout, the captain and the fighters said this in 2006, and their faces. A film of 2005
 * to 2007 would settle it.
 */
const HEARD_OF_YOU: DialogueTree = [
    player => [Mood.happy, `Well, I've done my bit to help with that.`],
    npc => [Mood.neutral, `Yes, I heard. Now please let me get on with my guard duties.`],
];
const PRICE_OF_CANNONS: DialogueTree = [
    player => [Mood.quiz, `Cannons? Those sound expensive.`],
    npc => [
        Mood.neutral,
        `A new cannon can cost 750,000 coins, and the ammo isn't easy to get, but they do up to 30 hitpoints of damage with each shot. When you've got an important mine like this one to protect, it's worth the expense.`,
    ],
    player => [Mood.happy, `Thanks for the information.`],
    npc => [Mood.neutral, `You're welcome. Now please let me get on with my guard duties.`],
];
/** The sentries of the dwarves' camp south of Ice Mountain, where Nulodion is: mcannonguard.rs2, which has another end for whoever has mended their cannon. */
const mineGuard = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello.`],
    npc => [Mood.angry, `Don't distract me while I'm on duty! This mine has to be protected!`],
    player => [Mood.quiz, `What's going to attack a mine?`],
    npc => [
        Mood.angry,
        `Goblins! They wander everywhere, attacking anyone they think is small enough to be an easy victim. We need more cannons to fight them off properly.`,
    ],
    ...(questProgressOf(player, 'rs:dwarf_cannon') === 'complete' ? HEARD_OF_YOU : PRICE_OF_CANNONS),
    player => [Mood.neutral, `Alright, I'll leave you alone now.`],
];

const lookout = ({ displayName }: Player): DialogueTree => [
    npc => [Mood.angry, `HALT! Who goes there?`],
    options => [
        `Don't worry, I'm not going to cause trouble.`,
        [
            player => [Mood.happy, `Don't worry, I'm not going to cause trouble.`],
            npc => [Mood.neutral, `But you shouldn't be here - be off with you!`],
            player => [Mood.neutral, `I was going anyway.`],
        ],
        `I am ${displayName} the Mighty!`,
        [
            player => [Mood.happy, `I am ${displayName} the Mighty!`],
            npc => [
                Mood.neutral,
                `Mighty? You look like another of those silly adventurers who thinks they're the bee's knees just because they've done a few lousy quests!`,
            ],
            player => [Mood.neutral, `Well it sounds better than sitting on this rooftop all day looking at trees!`],
            npc => [Mood.angry, `I'll have you know it's a very important job guarding this jail!`],
            npc => [
                Mood.neutral,
                `If anyone comes sneaking in here to mess around with the prisoners, the lads downstairs will make mincemeat of them, and I'll be here to pick them off if they try to escape.`,
            ],
            player => [Mood.quiz, `You mean people aren't meant to be able to shoot the prisoners in the cells?`],
            npc => [Mood.neutral, `Yes, that's right.`],
            player => [Mood.laugh, `Okay, it's been nice talking to you.`],
        ],
        `No-one, there's no-one here.`,
        [
            player => [Mood.happy, `No-one, there's no-one here.`],
            npc => [Mood.neutral, `What? I can see you!`],
            player => [Mood.happy, `No, you're just imagining it. Perhaps you've been up here in the sun for too long?`],
            npc => [Mood.confused, `So who am I talking to?`],
            player => [Mood.happy, `Oh dear, you've started talking to yourself. That's a common sign that you're going mad!`],
            npc => [Mood.confused, `But... but... you're standing right there...`],
            text => `Maybe you should leave him alone now.`,
        ],
    ],
];

const UNIFORM = ['rs:bronze_med_helm', 'rs:iron_chainbody'];
const captain = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    npc => [
        Mood.angry,
        UNIFORM.every(piece => player.isItemEquipped(piece))
            ? `That would be Hello SIR to you guard! Get out of here and go guard something!`
            : `That would be Hello SIR to you guard! And what are you doing out of uniform? Get out of here and get in uniform!`,
    ],
    player => [Mood.confused, `Errr... ok...`],
    npc => [Mood.angry, `That's Ok SIR!`],
    player => [Mood.confused, `Umm... ok...Sir.`],
    text => `You think it best not to persue that line of questioning.`,
];

const ruantun: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    npc => [Mood.neutral, `You ssshould not be down here...`],
    options => [
        `Who are you?`,
        [
            player => [Mood.quiz, `Who are you?`],
            npc => [Mood.neutral, `My name isss unimportant... I live only to ssserve my massster.`],
            player => [Mood.confused, `Um... Okay then.`],
        ],
        `Why are you down here?`,
        [
            player => [Mood.quiz, `Why are you down here?`],
            npc => [
                Mood.neutral,
                `Thisss isss where I belong... Beingsss sssuch as myssself cannot abide in the light... It is in the darknesss where we find our homesss...`,
            ],
            player => [Mood.confused, `Uh... Okay then.`],
        ],
        `Can I use your anvil?`,
        [
            player => [Mood.quiz, `Can I use your anvil?`],
            npc => [Mood.neutral, `Of courssse you may... I have very little ussse for it nowadaysss...`],
            player => [Mood.confused, `Uh... Thanks, I guess.`],
        ],
    ],
];

type Way = 'place' | 'pass' | 'bye';
const bedabinFighter = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'npc' }];
    let greets = true;
    for (let asked: Way | null = 'place'; asked && asked !== 'bye'; ) {
        const chosen: { way: Way | null } = { way: null };
        const pick = (way: Way) => execute(() => (chosen.way = way));
        await dialogue(participants, [
            ...(greets ? [npc => [Mood.happy, `Hello Effendi! How can I help you?`]] : []),
            options => [
                `What is this place?`,
                [
                    player => [Mood.quiz, `What is this place?`],
                    npc => [Mood.neutral, `This is the camp of the Bedabin. Talk to our leader, Al Shabim, he'll be happy to chat.`],
                    pick('place'),
                ],
                `Where is the Shantay Pass?`,
                [
                    player => [Mood.quiz, `Where is the Shantay Pass?`],
                    npc => [Mood.neutral, `It is north-east of here effendi, across the trackless desert. It will be a thirsty trip!`],
                    pick('pass'),
                ],
                `Okay, thanks`,
                [player => [Mood.neutral, `Okay, thanks`], pick('bye')],
            ],
        ] as DialogueTree);
        greets = false;
        asked = chosen.way;
    }
};

const BEER = 'rs:beer';
const BEER_PRICE = 2;
const serveBeer = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (coinsHeld(player) < BEER_PRICE) {
        await dialogue([player, { npc, key: 'npc' }], [player => [Mood.sad, `I'm sorry but I don't have enough money!`]]);
        return;
    }
    payCoins(player, BEER_PRICE);
    giveOrDrop(player, { itemId: gameId(BEER), amount: 1 });
};
const OVER_THE_BAR = 2;
const lucy = ({ appearance }: Player): DialogueTree => [
    npc => [Mood.happy, `Hi! I'm Lucy. Welcome to the Party Room!`],
    player => [Mood.happy, `One beer please Lucy!`],
    npc => [Mood.happy, `Coming right up ${appearance.gender === 0 ? 'sir' : `ma'am`}! That's two gold please.`],
];

export default {
    pluginId: 'rs:keepers_talk',
    hooks: [
        plainTalk('rs:guard:3', mineGuard),
        plainTalk('rs:guard:2705', lookout),
        plainTalk('rs:black_knight_captain', captain),
        plainTalk('rs:ruantun', ruantun),
        { ...plainTalk('rs:bedabin_nomad_fighter', []), handler: bedabinFighter },
        { ...plainTalk('rs:lucy', lucy, serveBeer), approachRange: OVER_THE_BAR },
    ],
} as ContentPlugin;
