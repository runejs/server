import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { openBook } from '@plugins/items/books/book-reader';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside } from '@plugins/quests/waits-there';
import { Item, Stage, carries, gives, goesFrom, isDone, notes, notesOf, stageOf } from './stages';

/** Koftik, the King's scout, in his five places: koftik.rs2, whose faces these are. */
export const KOFTIK_OUTSIDE = 'rs:koftik';
export const KOFTIK_AT_BRIDGE = 'rs:koftik:973';
export const KOFTIK_AT_GRID = 'rs:koftik:974';
export const KOFTIK_MAD = 'rs:koftik:975';
export const KOFTIK_HIMSELF = 'rs:koftik:976';

const says = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'koftik' }], tree);

const LL_CHANCE_IT = `I'll take my chances.`;
const TELL_MORE = `Tell me more...`;
export const meetsKoftik = async (player: Player, koftik: Npc): Promise<void> => {
    await says(player, koftik, [
        player => [Mood.happy, `Hello there, are you the King's scout?`],
        koftik => [Mood.happy, `That I am, brave adventurer.\nKing Lathas informed me\nthat you need to cross these mountains.`],
        koftik => [Mood.neutral, `I'm afraid you'll have to go through the ancient underground pass...`],
        player => [Mood.happy, `That's OK, I've travelled through many a cave in my time.`],
        koftik => [Mood.shock, `These caves are different... They're filled with the spirit of Zamorak!`],
        koftik => [
            Mood.neutral,
            `You can feel it as you wind your way round the stalagmites.. an icy chill that penetrates the very fabric of your being...`,
        ],
        koftik => [Mood.neutral, `Not so many travellers come down here these days, ...but there are some who are still foolhardy enough.`],
        execute(() => goesFrom(player, Stage.asked, Stage.metKoftik)),
        options => [
            LL_CHANCE_IT,
            [player => [Mood.bored, LL_CHANCE_IT], koftik => [Mood.neutral, `Okay traveller, I'll catch up with you by the bridge.`]],
            TELL_MORE,
            [
                player => [Mood.neutral, TELL_MORE],
                koftik => [
                    Mood.neutral,
                    `I remember seeing one such warrior. Going by the name of Randas... ..he stood tall and proud like an Elven King...`,
                ],
                koftik => [
                    Mood.neutral,
                    `...That same pride made him vulnerable to Zamorak's calls. Randas' worthy desire to be a great and mighty warrior also made him corruptible to Zamorak's promises of glory.`,
                ],
                koftik => [
                    Mood.neutral,
                    `..Zamorak showed him a way to achieve his goals by appealing to that most base and dark nature ...that resides in all of us.`,
                ],
                player => [Mood.shock, `What happened to him?`],
                koftik => [Mood.sad, `No one knows...`],
            ],
        ],
    ]);
};

const NOT_YET = `No, not yet.`;
const HAVE_TOLD = `Yes, I've told him.`;
const outside = (stage: number): DialogueTree | undefined => {
    if (stage === Stage.metKoftik) {
        return [koftik => [Mood.neutral, `I know it's scary in there, but you'll have to go in alone. I'll catch up as soon as I can.`]];
    }
    // RuneScape's transcript: Lost City has him speak of voices already here
    if (stage === Stage.overBridge) {
        return [
            player => [Mood.neutral, `Hello Koftik.`],
            koftik => [Mood.neutral, `Once you're over the bridge keep going straight ahead, I'll meet you further up.`],
        ];
    }
    if (stage === Stage.downWell || stage === Stage.killedUnicorn) {
        return [
            player => [Mood.neutral, `Hello Koftik.`],
            koftik => [Mood.shock, `It scares me in there, ... The voices, don't you hear them?`],
            player => [Mood.neutral, `You'll be okay Koftik...`],
        ];
    }
    if (stage === Stage.ibanIsDead) {
        return [
            player => [Mood.happy, `Thanks for getting me out Koftik.`],
            koftik => [Mood.happy, `Always a pleasure squire. Have you informed the king about Iban?`],
            options => [
                NOT_YET,
                [
                    player => [Mood.neutral, NOT_YET],
                    koftik => [
                        Mood.neutral,
                        `Traveller, this is no time to linger. The King must know that Iban is dead. This is a truly historical moment for Ardougne.`,
                    ],
                ],
                HAVE_TOLD,
                [player => [Mood.happy, HAVE_TOLD], koftik => [Mood.happy, `Good to hear, the sooner we find King Tyras the better.`]],
            ],
        ];
    }
    return undefined;
};

const HOWS_THINGS: DialogueTree = [
    player => [Mood.quiz, `Hello Koftik.`],
    koftik => [Mood.happy, `Hello, how's things?`],
    player => [Mood.happy, `Not bad, yourself?`],
    koftik => [Mood.neutral, `I'm good... just keeping an eye out.`],
];
const HOWS_THINGS_OUTSIDE: DialogueTree = [
    player => [Mood.quiz, `Hello Koftik.`],
    koftik => [Mood.happy, `Hello Adventurer, how's things?`],
    ...HOWS_THINGS.slice(2),
];

export const talkToKoftikOutside: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) === Stage.asked) {
        await meetsKoftik(player, npc);
        return;
    }
    const tree = isDone(player) ? HOWS_THINGS_OUTSIDE : outside(stageOf(player));
    if (!tree) {
        player.sendMessage("Koftik doesn't seem interested in talking.");
        return;
    }
    await says(player, npc, tree);
};

const DIARY = {
    title: 'The Diary of Randas',
    pages: [
        'It began as a whisper in my ears. Dismissing the sounds as the whistling of the wind, I steeled myself against these forces, and continued on my way.||But the whispers became|moans...',
        'At once fearsome and enticing like the call of some beautiful siren.|||Join us!||Our greatness lies within you, but only Zamorak can unlock your potential...',
    ],
};
const JUST_LITTER = `Not to worry, probably just litter.`;
const WHAT_SAYS_IT = `What does it say?`;
/** A cloth for whoever carries none, as often as he is asked. */
const givesCloth = (player: Player): DialogueTree => [
    execute(() => gives(player, Item.cloth)),
    item => [Item.cloth, `Koftik gives you a damp cloth.`],
];

export const talkToKoftikAtBridge: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const lacksCloth = !carries(player, Item.cloth);
    if (stage === Stage.ibanIsDead) {
        await says(player, npc, [
            player => [Mood.happy, `Thanks for getting me out Koftik.`],
            koftik => [Mood.happy, `Always a pleasure squire.`],
            ...(lacksCloth
                ? [
                      koftik => [Mood.neutral, `I found this cloth amongst the charred remains of some arrows, perhaps you need it?`],
                      ...givesCloth(player),
                  ]
                : []),
        ]);
        return;
    }
    if (stage !== Stage.metKoftik) {
        await says(player, npc, [
            player => [Mood.happy, `Hi Koftik.`],
            ...(lacksCloth
                ? [
                      koftik => [Mood.neutral, `Hi - I found this cloth amongst the charred remains of some arrows, perhaps you need it?`],
                      ...givesCloth(player),
                  ]
                : []),
        ]);
        return;
    }
    let reads = false;
    const heard = await says(player, npc, [
        player => [Mood.quiz, `Koftik, how can we cross the bridge?`],
        koftik => [Mood.confused, `I'm not sure, seems as if others were here before us though...`],
        ...(lacksCloth
            ? [
                  koftik => [Mood.neutral, `I found this cloth amongst the charred remains of some arrows.`],
                  player => [Mood.shock, `Charred arrows? They must have been trying to burn something. Or someone!`],
                  execute(() => {
                      gives(player, Item.cloth);
                      player.sendMessage('Koftik gives you a damp cloth...');
                  }),
              ]
            : []),
        player => [Mood.neutral, `Interesting... we better keep our eyes open.`],
        koftik => [Mood.neutral, `I have also found the remains of a book...`],
        options => [
            JUST_LITTER,
            [player => [Mood.neutral, JUST_LITTER], koftik => [Mood.confused, `Well.. maybe?`]],
            WHAT_SAYS_IT,
            [
                player => [Mood.neutral, WHAT_SAYS_IT],
                koftik => [Mood.neutral, `It seems to be written by the adventurer Randas. It reads...`],
                execute(() => {
                    reads = true;
                }),
            ],
        ],
    ]);
    if (heard && reads) {
        openBook(player, DIARY.title, DIARY.pages);
    }
};

export const talkToKoftikAtGrid: npcInteractionActionHandler = async ({ player, npc }) => {
    await says(
        player,
        npc,
        stageOf(player) >= Stage.ibanIsDead
            ? HOWS_THINGS
            : [
                  player => [Mood.quiz, `Hello Koftik.`],
                  koftik => [Mood.neutral, `Do you hear them? The voices tell me things.`],
                  player => [Mood.happy, `Are you OK?`],
                  koftik => [
                      Mood.neutral,
                      `The path of the righteous man is beset on all sides by the iniquities of the selfish and the tyranny of evil men.`,
                  ],
                  player => [Mood.happy, `Tyranny of the righteous? What?`],
                  koftik => [Mood.neutral, `So many paths to choose...\nHere we must all take our own path.`],
              ],
    );
};

const IS_THAT_YOU: DialogueTree = [
    koftik => [Mood.shock, `Traveller is that you?.. my friend on a mission!`],
    player => [Mood.quiz, `Koftik, you're still here, you should leave.`],
    koftik => [Mood.quiz, `Leave?...leave?..this is my home now. Home with my lord, he talks to me, he's my friend.`],
    text => `Koftik seems to be in a weak state of mind.`,
    player => [Mood.neutral, `Koftik you really should leave these caverns.`],
    koftik => [Mood.angry, `Not now, we're all the same down here. There's just you and those Dwarfs left to be converted.`],
    player => [Mood.quiz, `Dwarfs?`],
    koftik => [Mood.angry, `Foolish Dwarfs, still believing that they can resist. No one resists Iban, go traveller.`],
    koftik => [Mood.shock, `The Dwarfs to the south, they're not safe in the south.`],
    koftik => [Mood.angry, `We'll show them, go slay them m'lord. He'll be so proud, that's all I want.`],
    player => [Mood.sad, `I'll pray for you.`],
];
export const talkToMadKoftik = async ({ player, npc }: { player: Player; npc: Npc }): Promise<void> => {
    if (stageOf(player) >= Stage.ibanIsDead) {
        await says(player, npc, HOWS_THINGS);
        return;
    }
    if (notesOf(player).metMadKoftik) {
        await says(player, npc, [
            koftik => [
                Mood.happy,
                `Nice job killing those Paladins. You're much closer to his side now. Perhaps you could kill those dwarfs to the south...`,
            ],
        ]);
        return;
    }
    notes(player, { metMadKoftik: true });
    await says(player, npc, IS_THAT_YOU);
};

const AT_THE_WAY_IN = new Position(2481, 9717, 0);
/** Himself again, once Iban is dead: he leads one out. */
export const isLedOut = async ({ player, npc }: { player: Player; npc: Npc }): Promise<void> => {
    const heard = await says(player, npc, [
        koftik => [Mood.confused, `Traveller, where am I? I can't remember a thing!`],
        player => [Mood.sad, `We were losing you to Iban's influence...`],
        koftik => [Mood.confused, `What?..of course, the voices. ...But they've stopped. What happened?`],
        player => [Mood.neutral, `Iban's dead, I destroyed him.`],
        koftik => [
            Mood.happy,
            `You've done well, now we must inform the King. He'll have to send in some high mages to resurrect the Well of Voyage. Follow me, I'll lead you out.`,
        ],
        player => [Mood.happy, `At last! I've had enough of caves.`],
    ]);
    if (!heard) {
        return;
    }
    player.sendMessage('Koftik leads you back up through the winding caverns...');
    if (await waitsBeside(player, 2)) {
        player.teleport(AT_THE_WAY_IN.copy());
        player.sendMessage('...and back to the cave entrance.');
    }
};

const HE_IS_NEAR = 9;
/** The last cave's way out, which is by him. */
export const entersLastCave: objectInteractionActionHandler = async ({ player }) => {
    const koftik = npcNear(player, KOFTIK_HIMSELF, HE_IS_NEAR);
    if (koftik) {
        await isLedOut({ player, npc: koftik });
    }
};
