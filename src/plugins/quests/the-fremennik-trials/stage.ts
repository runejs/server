import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeItems } from '@plugins/travel/fare';
import { BLESSED_LYRE, Jingle, LYRE, OLAF, Seq, tunesLyre } from './lyre';
import { isFremennik, isUnderWay, trialOf, update, wins } from './stages';

/** The longhall's stage: its bouncer, the four who always sit before it, and the epic that wins Olaf's vote. viking_olaf.rs2. */
export const BOUNCER = 'rs:longhall_bouncer';
export const HECKLERS = ['rs:ospak', 'rs:styrmir', 'rs:torbrund', 'rs:fridgeir'];
const DOOR_LEAF = 4249;
const NEAR = 10;

const isOnStage = ({ x, y, level }: Position): boolean => level === 0 && x >= 2655 && x <= 2662 && y >= 3682 && y <= 3685;
const isBard = (player: Player): boolean => isFremennik(player) || trialOf(player, 'olaf') === 'won';
const mayPlay = (player: Player): boolean => trialOf(player, 'olaf') === 'started' && player.inventory.has(BLESSED_LYRE);

const NEVER_AGAIN: DialogueTree = [
    bouncer => [Mood.angry, `You can't go through there. Talent only, backstage.`],
    player => [Mood.angry, `But I'm a Bard!`],
    bouncer => [
        Mood.neutral,
        `No you're not. I saw your performance. I was paid well to keep you from ever setting foot on stage here again.`,
    ],
];

const SONGS: [title: string, verse: DialogueTree][] = [
    [
        'Tie Me Chompy Bird Down',
        [
            player => [
                Mood.neutral,
                `Tie me chompy bird down, Rantz Tie me chompy bird down! Me stickers don't get no quicker, So tie me chompy bird down!`,
            ],
        ],
    ],
    ['Murphy Row The Boat Ashore', [player => [Mood.neutral, `Murphy row the boat ashore... We are siiiiinking...`]]],
    [
        "My Old Man's A Miner",
        [player => [Mood.neutral, `My old man's a miner, Spends all day mining ore, He wears a dragon ammy, And lives in Falador - Oi!`]],
    ],
    [
        'Elvarg The Magic Dragon',
        [
            player => [
                Mood.neutral,
                `Elvarg the magic dragon... Lives by the sea... He spends all his days eating folk, And dies occasionally...`,
            ],
        ],
    ],
];

const wantsToHear: DialogueTree = [
    bouncer => [Mood.neutral, `Get lost, outerlander. Performers only past this point.`],
    player => [Mood.happy, `But I am a performer!`],
    bouncer => [Mood.quiz, `Oh, really? So where's your instrument?`],
    player => [Mood.shifty, `Um... I'm an acapella bard?`],
    bouncer => [Mood.quiz, `Oh, really? You won't mind singing me a quick song then.`],
    options => titled('Select the song to sing', SONGS.flat()),
    bouncer => [Mood.neutral, `That was a pile of tosh. Get lost, outerlander. You're a bard like I'm a goblin. Do I look stupid to you?`],
    player => [Mood.neutral, `Well, actually...`],
    bouncer => [Mood.neutral, `I said, get lost.`],
];

const atHisDoor = (player: Player): DialogueTree =>
    isBard(player)
        ? NEVER_AGAIN
        : player.inventory.has(BLESSED_LYRE)
          ? [bouncer => [Mood.neutral, `You have an instrument now, huh? Go on through the door.`]]
          : [bouncer => [Mood.angry, `Hey, outerlander. You can't go through there. Talent only, backstage.`]];

export const talkToBouncer: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'bouncer' }], atHisDoor(player));
};

export const opensStageDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const isGoingIn = onDoorAxis(player, object);
    if (!isGoingIn || mayPlay(player)) {
        await walkThroughDoor(player, object, DOOR_LEAF, isGoingIn);
        const bouncer = isGoingIn && npcNear(player, BOUNCER, NEAR);
        if (bouncer) {
            await dialogue(
                [player, { npc: bouncer, key: 'bouncer' }],
                [
                    bouncer => [
                        Mood.neutral,
                        `Yeah, you're good to go through. Olaf tells me you're some kind of outerlander bard here on tour. I doubt you're worse than Olaf is.`,
                    ],
                ],
            );
        }
        return;
    }
    const bouncer = npcNear(player, BOUNCER, NEAR);
    if (bouncer) {
        const tree = isBard(player) ? NEVER_AGAIN : isUnderWay(player) ? wantsToHear : atHisDoor(player);
        await dialogue([player, { npc: bouncer, key: 'bouncer' }], tree);
    }
};

export const talkToHeckler: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'heckler' }], [heckler => [Mood.angry, `Shhh! I'm waiting for the show!`]]);
};

type Verses = [string, string, string, string];
/** Whose level is sung of when several are ninety-nine: in the script's own order, "not sure how ordering of 99's works". */
const SUNG_OF: [skill: SkillName, name: string][] = [
    ['cooking', 'Cooking'],
    ['woodcutting', 'Woodcutting'],
    ['fletching', 'Fletching'],
    ['fishing', 'Fishing'],
    ['firemaking', 'Firemaking'],
    ['crafting', 'Crafting'],
    ['smithing', 'Smithing'],
    ['mining', 'Mining'],
    ['herblore', 'Herblore'],
    ['agility', 'Agility'],
    ['thieving', 'Thieving'],
    ['runecrafting', 'Runecraft'],
];
const OF_QUESTS: [questId: string, verses: Verses][] = [
    [
        'rs:legends_quest',
        [
            'I cannot even start to list',
            "The amount of foes I've killed.",
            'I will simply tell you this:',
            "I've joined the Legends' Guild!",
        ],
    ],
    [
        'rs:heroes_quest',
        ['When it comes to fighting', 'I hit my share of zeroes', "But I'm well respected at", 'The Guild reserved for Heroes.'],
    ],
    [
        'rs:dragon_slayer',
        [
            'The thought of lots of questing',
            'Leaves some people unfulfilled,',
            'But I have done my simple best, in',
            "Entering the Champions' Guild.",
        ],
    ],
];

/** UNVERIFIED (FT-36): which comes first of several skills at 99. */
export const versesFor = (player: Player): Verses => {
    const best = SUNG_OF.find(([skill]) => player.skills[skill].levelForExp === 99);
    if (best) {
        return [
            'When people speak of training',
            "Some people think they're fine.",
            'But they just all seem jealous that',
            `My ${best[1]}'s ninety-nine!`,
        ];
    }
    const quest = OF_QUESTS.find(([questId]) => player.quests.some(each => each.questId === questId && each.complete));
    return (
        quest?.[1] ?? [
            `${player.displayName} is my name,`,
            "I haven't much to say.",
            'But since I have to sing this song,',
            "I'll just go ahead and play.",
        ]
    );
};

const HECKLES = [
    'YOU ARE A TERRIBLE BARD!',
    "Don't give up your day job outerlander!",
    'I thought somebody was murdering a cat!',
    'You know, I actually quite liked that verse...',
    "That's kind of catchy. Irritating. But catchy.",
    "Hey, I've done that quest too!",
    'I have produced better sounds in the outhouse!',
    'Your song makes no sense outerlander!',
    'What kind of bard are you anyway?',
    'I have met cows more musical than you!',
    'When do you get to the good parts?',
    'Truly, this is the worst sound I have ever heard!',
    'looting and drinking part?',
    'Please tell me that was the last verse...',
    'Please... Kill me now...',
    'You call THAT singing?',
    'Never before have mine ears been so offended!',
    'Worst. Bard. EVER.',
    'Please, ye gods! Make it stop!',
    'If you stopped singing',
    'The screams of my dying comrades sound better!',
    'My grandmother could do better, and she is dead!',
    'I do such feats before breakfast!',
    'would torture us so, outerlander?',
    'Is your singing some kind of outerlander weapon?',
];
const HECKLES_ONE_IN = 20;
/** npc_queue(11, 0, random(4)): none is quicker than the next tick. */
const ANSWERS_WITHIN = 3;

const theyReact = (player: Player): void => {
    for (const key of HECKLERS) {
        if (random() < 1 / HECKLES_ONE_IN) {
            const heckler = npcNear(player, key, NEAR);
            void schedule(Math.max(1, randomBetween(0, ANSWERS_WITHIN))).then(() => {
                if (heckler?.exists) {
                    heckler.say(HECKLES[randomBetween(0, HECKLES.length - 1)]);
                }
            });
        }
    }
};

const FACES = new Position(2658, 3670, 0);
const VERSE_LASTS = 3;

const performs = async (player: Player): Promise<void> => {
    let isSung = false;
    await onObstacle(player, async () => {
        player.face(FACES);
        if (!(await waitsThere(player, 1))) {
            return;
        }
        for (const [at, verse] of versesFor(player).entries()) {
            player.music.jingle(at === 0 ? Jingle.OPENING : Jingle.REFRAIN);
            player.playAnimation(Seq.PLAYS);
            player.overhead(verse);
            theyReact(player);
            if (!(await waitsThere(player, VERSE_LASTS))) {
                return;
            }
        }
        isSung = true;
    });
    if (!isSung) {
        return;
    }
    player.music.jingle(Jingle.TUNED);
    player.sendMessage('Your lyre is perfectly tuned.');
    player.sendMessage("Congratulations! You have completed the Bard's Trial!");
    player.sendMessage("As you finished playing you felt Fossegrimen's power leave you...");
    theyReact(player);
    player.playAnimation(Seq.PUTS_AWAY);
    // Won with the last chord, however much of Olaf they hear out
    winsBard(player);
    const olaf = npcNear(player, OLAF, 2 * NEAR);
    if (olaf) {
        await dialogue(
            [player, { npc: olaf, key: 'olaf' }],
            [
                olaf => [
                    Mood.neutral,
                    `Wow! That was awesome! You are one of the greatest bards I have ever had the pleasure of watching performing!`,
                ],
                olaf => [Mood.neutral, `You have certainly earned my vote! I hope we can duet together soon!`],
            ],
        );
    }
};

/** The blessing goes from every lyre that had it, in the pack and the bank, and Lalli's pot is empty again. */
const winsBard = (player: Player): void => {
    player.sendMessage('You feel the musical ability from the Fossegrimen leave you...');
    wins(player, 'olaf');
    update(player, { soup: [] });
    const blessed = takeItems(player, gameId(BLESSED_LYRE), player.inventory.size);
    for (let lyre = 0; lyre < blessed; lyre++) {
        player.giveItem(LYRE);
    }
    const inBank = player.bank.findIndex(gameId(BLESSED_LYRE));
    if (inBank !== -1) {
        const { amount } = player.bank.items[inBank]!;
        player.bank.set(inBank, null);
        player.giveBankItem({ itemId: gameId(LYRE), amount });
    }
};

export const playsBlessedLyre: itemInteractionActionHandler = async ({ player }) => {
    if (!isOnStage(player.position) || !(isBard(player) || trialOf(player, 'olaf') === 'started')) {
        await tunesLyre(player);
    } else if (isBard(player)) {
        player.sendMessage("You have already completed the Bard's Trial.");
    } else {
        player.sendMessage('You withdraw your lyre.');
        await performs(player);
    }
};
