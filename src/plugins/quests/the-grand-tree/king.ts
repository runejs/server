import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { goesTo, nearestTo } from './people';
import { ROOT_WITH_ROCK, TRAPDOOR, TRAPDOOR_OPEN } from './roots';
import {
    BARK,
    COMPLETE,
    FLAT,
    GUARD,
    KING,
    PLANS,
    QUEST_ID,
    ROCK,
    Stage,
    THICK,
    TRANSLATIONS,
    TWIGS,
    goesFrom,
    owns,
    stageOf,
    takesAll,
} from './stages';
import { tellsWhatHeSaid } from './translation';

/** King Narnode Shareen, in his hall, among the roots and at the prison: king_narnode.rs2. UNVERIFIED (CQ-119). */
const UNDERGROUND = 6400;
const isBelow = ({ position }: { position: Position }): boolean => position.y > UNDERGROUND;

const gives = (player: Player, ...keys: string[]): void => {
    keys.forEach(key => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));
};

// --- Down among the roots with him, and up again ---

const BY_TRAPDOOR = new Position(2464, 3498, 0);
const STOOPS_AT = new Position(2464, 3497, 0);
const LANDS_BELOW = new Position(2463, 9896, 0);
const BELOW_TRAPDOOR = new Position(2464, 9898, 0);
const LADDER = new Position(2463, 9897, 0);
const [STOOPS, REACHES] = [827, 828];
const FINDS_KING_WITHIN = 7;
const STANDS_OPEN_FOR = standsFor(10);

const opensTrapdoor = (player: Player): void => {
    const { object } = activeWorld.findObjectAtLocation(player, TRAPDOOR.id, TRAPDOOR.at);
    if (object) {
        void showStage(player.instance, object, TRAPDOOR_OPEN, STANDS_OPEN_FOR);
    }
};

const leadsDown = async (player: Player, king: Npc): Promise<void> => {
    let below: Npc | undefined;
    await onObstacle(player, async () => {
        try {
            await goesTo(king, BY_TRAPDOOR);
            king.face(TRAPDOOR.at.copy());
            opensTrapdoor(player);
            king.say('Down here.');
            await walkUpTo(player, STOOPS_AT);
            player.face(TRAPDOOR.at.copy());
            await tick();
            player.playAnimation(STOOPS);
            await tick();
        } finally {
            king.resumeWandering();
        }
        player.teleport(LANDS_BELOW.copy());
        await pDelay(2);
        below = nearestTo(player.position, player, KING, FINDS_KING_WITHIN);
        if (below) {
            await goesTo(below, new Position(LANDS_BELOW.x + 1, LANDS_BELOW.y, 0));
            below.resumeWandering();
        }
    });
    if (below && player.inWorld) {
        await tellsOfRoots(player, below);
    }
};

const leadsUp = async (player: Player, king: Npc): Promise<void> =>
    onObstacle(player, async () => {
        try {
            await goesTo(king, BELOW_TRAPDOOR);
            king.face(LADDER.copy());
            await tick();
            king.say('Up here.');
            await walkUpTo(player, new Position(BELOW_TRAPDOOR.x, BELOW_TRAPDOOR.y - 1, 0));
            player.face(LADDER.copy());
            await tick();
            player.playAnimation(REACHES);
            await tick();
        } finally {
            king.resumeWandering();
        }
        player.teleport(STOOPS_AT.copy());
    });

// --- What he asks ---

const ROOM_FOR_BOTH = 2;
const willHelp = (player: Player, leads: () => void): DialogueTree =>
    [
        player => [Mood.happy, `I'd be happy to help!`],
        king => [Mood.happy, `Thank Guthix for your arrival!`],
        king => [Mood.neutral, `The first task is to find out what's killing the tree.`],
        player => [Mood.quiz, `Do you have an idea?`],
        king => [
            Mood.neutral,
            `My top tree guardian, Glough, believes it's human sabotage. I'm not so sure! The only way to know for sure is to talk to Hazelmere.`,
        ],
        player => [Mood.quiz, `Who's Hazelmere?`],
        king => [
            Mood.neutral,
            `Hazelmere is one of the mages that created the Grand Tree! He is the only one that has survived from that time. Take this bark sample to him, he will be able to help!`,
        ],
        ...(player.inventory.getOpenSlotCount() < ROOM_FOR_BOTH
            ? [king => [Mood.neutral, `Hmm. Looks like you can't carry anymore. Put a couple of things down and come back to me.`]]
            : [
                  // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "has given you" here and with the book
                  item => [BARK, `The king shows you a sample of bark.`, FLAT],
                  king => [Mood.neutral, `The mage only talks in the old tongue, you'll need this.`],
                  item => [TRANSLATIONS, `The king shows you a translation book.`, THICK],
                  player => [Mood.quiz, `What is it?`],
                  king => [
                      Mood.neutral,
                      `It's a translation book, you'll need it to translate what Hazelmere says. Do that carefully! His words are our only hope! You'll find his dwellings high upon a towering hill, on an island east of Yanille.`,
                  ],
                  execute(() => {
                      goesFrom(player, Stage.notStarted, Stage.started);
                      gives(player, BARK, TRANSLATIONS);
                      leads();
                  }),
              ]),
    ] as DialogueTree;

const ofRoots = (player: Player, leads: () => void): DialogueTree => [
    player => [Mood.quiz, `So what is this place?`],
    king => [Mood.neutral, `These, my friend, are the foundations of the stronghold.`],
    player => [Mood.neutral, `They look like roots to me.`],
    king => [
        Mood.neutral,
        `Not just any roots Traveller!\nThese were created by gnome mages eons ago,\nsince then they have grown to become a mighty stronghold!`,
    ],
    player => [Mood.neutral, `Impressive. What exactly is the problem?`],
    king => [
        Mood.scared,
        `In the last two months our tree guardians have\nreported continuing deterioration of the Grand\nTree's health. I've never seen this before!\nIt could be the end for us all!`,
    ],
    player => [Mood.quiz, `You mean the tree is ill?`],
    king => [Mood.neutral, `In effect yes. Would you be willing to help us discover what is happening to the tree?`],
    options => [
        `I'm sorry, I don't want to get involved.`,
        [
            player => [Mood.sad, `I'm sorry, I don't want to get involved.`],
            king => [Mood.sad, `I understand Traveller.\nPlease keep this to yourself.`],
            player => [Mood.neutral, `Of course.`],
            execute(leads),
        ],
        `I'd be happy to help!`,
        willHelp(player, leads),
    ],
];
/** His head alone speaks of the way up: he sets off with it. */
const showsWayUp: DialogueTree = [king => [Mood.neutral, `I'll show you the way back up.`]];

const tellsOfRoots = async (player: Player, king: Npc): Promise<void> => {
    let isLed = false;
    const isOver = await dialogue(
        [player, { npc: king, key: 'king' }],
        ofRoots(player, () => (isLed = true)),
    );
    if (isOver && isLed && (await dialogue([player, { npc: king, key: 'king', minds: 'no' }], showsWayUp))) {
        await leadsUp(player, king);
    }
};

/** Whether they go down with him. */
const welcomes = (follows: () => void): DialogueTree => [
    king => [Mood.happy, `Welcome Traveller. I am King Narnode.\nIt's nice to see an outsider.`],
    player => [Mood.happy, `Hi! It seems to be a busy settlement.`],
    king => [Mood.scared, `For now.`],
    options => [
        `You seem worried, what's up?`,
        [
            player => [Mood.quiz, `You seem worried, what's up?`],
            king => [Mood.sad, `Traveller, Can I speak to you in strictest confidence?`],
            player => [Mood.neutral, `Of course sire.`],
            execute(follows),
        ],
        `I'll be off now.`,
        [
            player => [Mood.neutral, `I'll be off now.`],
            king => [Mood.neutral, `Enjoy your stay with us.\nThere are many things to see in my kingdom.`],
        ],
    ],
];
const meets = async (player: Player, king: Npc): Promise<void> => {
    let follows = false;
    const isOver = await dialogue(
        [player, { npc: king, key: 'king' }],
        welcomes(() => (follows = true)),
    );
    if (
        isOver &&
        follows &&
        (await dialogue([player, { npc: king, key: 'king', minds: 'no' }], [king => [Mood.shifty, `Not here, follow me.`]]))
    ) {
        await leadsDown(player, king);
    }
};

// --- What he gives again, and gives for the plans ---

const lostBook = (player: Player, line: string): DialogueTree => [
    player => [Mood.neutral, `I've lost the translation book.`],
    king => [Mood.neutral, `Don't worry, I have more.`],
    item => [TRANSLATIONS, line, THICK],
    execute(() => gives(player, TRANSLATIONS)),
];
const givesAgain = (player: Player): DialogueTree => [
    ...(player.inventory.has(BARK)
        ? []
        : ([
              player => [Mood.neutral, `I've lost the bark sample.`],
              king => [Mood.neutral, `Here's another sample, hang on to it this time!`],
              item => [BARK, `The king gives you another bark sample.`, FLAT],
              execute(() => gives(player, BARK)),
          ] as DialogueTree)),
    ...(player.inventory.has(TRANSLATIONS) ? [] : lostBook(player, `The king gives you another translation book.`)),
];

/** In any order but the one that is wanted on the pillars. */
export const shuffledTwigs = (): string[] => {
    const left: string[] = [...TWIGS];
    const order: string[] = [];
    while (left.length) {
        order.push(...left.splice(randomBetween(0, left.length - 1), 1));
    }
    return order.every((twig, place) => twig === TWIGS[place]) ? shuffledTwigs() : order;
};
const TWIGS_GIVEN = `The King has given you some twigs lashed together.`;

const twigsAgain = (player: Player): DialogueTree =>
    TWIGS.every(twig => owns(player, twig))
        ? []
        : [
              player => [Mood.neutral, `I've lost those twigs you gave me.`],
              king => [Mood.neutral, `Here take these, I don't see how it will help though.`],
              item => [TWIGS[0], TWIGS_GIVEN, FLAT],
              execute(() => {
                  takesAll(player, ...TWIGS);
                  gives(player, ...shuffledTwigs());
              }),
          ];

const seesPlans = (player: Player): DialogueTree =>
    [
        player => [Mood.neutral, `Look, I found this at Glough's home!`],
        item => [PLANS, `You give the King the invasion plans.`, FLAT],
        king => [Mood.shock, `If these are to be believed then this is terrible!`],
        king => [
            Mood.neutral,
            `But it's not proof, any one could have made these. Traveller, I understand your concern, I had guards search Glough's house but they found nothing suspicious, just these odd twigs.`,
        ],
        ...(player.inventory.getOpenSlotCount() < TWIGS.length
            ? [king => [Mood.neutral, `Hmm. Looks like you can't carry anymore. Put 4 things down and come back to me.`]]
            : [
                  item => [TWIGS[0], TWIGS_GIVEN, FLAT],
                  king => [
                      Mood.neutral,
                      `On the other hand, if Glough's right about the humans we will need an army of gnomes to protect ourselves. So I've decided to allow Glough to raise a mighty gnome army.`,
                  ],
                  king => [Mood.angry, `The Grand Tree's still slowly dying, if it is human sabotage we must respond!`],
                  execute(() => {
                      if (stageOf(player) === Stage.foundPlans && player.removeFirstItem(PLANS) !== -1) {
                          goesFrom(player, Stage.foundPlans, Stage.gotTwigs);
                          gives(player, ...shuffledTwigs());
                      }
                  }),
              ]),
    ] as DialogueTree;

// --- After the demon ---

const GUARD_WITHIN = 8;
/** He calls one of his guards, and has Glough's passage looked into. */
const hearsOfDemon = async (player: Player, king: Npc): Promise<void> => {
    const guard = nearestTo(player.position, player, GUARD, GUARD_WITHIN);
    const all = [player, { npc: king, key: 'king' }, { npc: guard ?? GUARD, key: 'guard' }];
    const says = (tree: DialogueTree): Promise<boolean> => dialogue(all, tree);
    const isHeard =
        (await says([
            king => [Mood.sad, `Traveller you're wounded! What happened?`],
            player => [Mood.angry, `It's Glough! He set a demon on me!`],
            king => [Mood.shock, `What?! Glough?! With a demon?!`],
            player => [
                Mood.angry,
                `Glough has a store of Daconia rocks further up the passage! He's been accessing the roots from a secret passage at his home.`,
            ],
            king => [Mood.angry, `Never! Not Glough! He's a good gnome at heart!`],
        ])) &&
        (await waitsThere(player, 0)) &&
        (await says([king => [Mood.angry, `Guard!`]])) &&
        (await waitsThere(player, 6)) &&
        (await says([guard => [Mood.neutral, `Sire!`], king => [Mood.neutral, `Go and check out that passage!`]])) &&
        (await waitsThere(player, 4));
    if (!isHeard) {
        return;
    }
    await says([
        guard => [Mood.angry, `We found Glough hiding under a horde of Daconia rocks!`],
        player => [Mood.laugh, `That's what I've been trying to tell you!\nGlough's been fooling you!`],
        king => [Mood.sad, `I..I don't know what to say!\nHow could I have been so blind?!`],
        king => [Mood.angry, `Guard! Call off the military training!`],
        king => [Mood.angry, `The humans are not attacking!`],
        guard => [Mood.neutral, `Yes sir!`],
        king => [Mood.sad, `You have my full apologies Traveller!`],
        king => [Mood.happy, `And my gratitude!`],
        execute(() => {
            goesFrom(player, Stage.beatDemon, Stage.searchesRoots);
            player.getQuest(QUEST_ID).metadata.root ??= randomBetween(ROOT_WITH_ROCK.first, ROOT_WITH_ROCK.last);
        }),
        king => [
            Mood.sad,
            `A reward will have to wait though, the tree is still dying!\nThe guards are clearing Glough's rock supply now\nbut there must be more Daconia hidden somewhere in the roots!\nHelp us search, we have little time!`,
        ],
    ]);
};

const getsRock = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Is this it?`],
    king => [Mood.happy, `Yes! Excellent, well done!`],
    item => [ROCK, `You give the King the Daconia rock.`, THICK],
    king => [Mood.happy, `It's incredible, the tree's health is improving already! I don't know what to say, we owe you so much!`],
    king => [Mood.sad, `To think Glough had me fooled all along!`],
    player => [Mood.happy, `All that matters now is that humans and gnomes can live together in peace!`],
    king => [Mood.laugh, `I'll drink to that!`],
    king => [
        Mood.happy,
        `From now on I vow to make this stronghold a welcoming place for all! I'll grant you access to all our facilities.`,
    ],
    player => [Mood.happy, `Thanks!`],
    player => [Mood.laugh, `I think!`],
    king => [
        Mood.neutral,
        `It should make your stay here easier. You can use the spirit tree to transport yourself, as well as the gnome glider. I also give you access to our mine.`,
    ],
    player => [Mood.quiz, `Mine?`],
    king => [
        Mood.neutral,
        `Very few know of the secret mine under the Grand Tree. If you push on the roots just to my north they will seperate and let you pass.`,
    ],
    player => [Mood.quiz, `Strange!`],
    king => [Mood.laugh, `That's magic trees for you!`],
    king => [Mood.happy, `All the best Traveller and thanks again!`],
    player => [Mood.happy, `You too, your highness!`],
    execute(() => {
        if (stageOf(player) === Stage.searchesRoots && player.inventory.has(ROCK)) {
            takesAll(player, ROCK);
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    }),
];

// --- Before the prison ---

/** At the prison, out of which he lets them. */
export const doubtsGlough = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I don't think you can trust Glough, your highness. He seems to have an unnatural hatred for humans.`],
    king => [
        Mood.neutral,
        `I know he can be a bit extreme at times. But he's the best tree guardian I have, he has made the gnomes paranoid about humans though.`,
    ],
    execute(() => goesFrom(player, Stage.foundJournal, Stage.outOfPrison)),
    king => [
        Mood.neutral,
        `I'm afraid Glough has placed guards on the front gate to stop you escaping! Let my glider pilot fly you away until things calm down around here.`,
    ],
    player => [Mood.neutral, `Well, OK.`],
    king => [Mood.sad, `I'm sorry again Traveller!`],
];

const says = (player: Player, isUpstairs: boolean): DialogueTree => {
    switch (stageOf(player)) {
        case COMPLETE:
            return [
                player => [Mood.happy, `Hello your highness!`],
                king => [Mood.happy, `Well, hello again Traveller! How are you?`],
                player => [Mood.happy, `I'm good thanks, how's the tree?`],
                king => [Mood.happy, `Better than ever, thanks to you!`],
            ];
        case Stage.searchesRoots:
            return [
                king => [Mood.quiz, `Traveller, have you managed to find the Daconia?`],
                ...(player.inventory.has(ROCK)
                    ? getsRock(player)
                    : ([
                          player => [Mood.sad, `No sign of it so far.`],
                          king => [Mood.sad, `The tree will still die if we don't find it!\nIt could be anywhere!`],
                          player => [Mood.happy, `Don't worry your highness! We'll find it!`],
                      ] as DialogueTree)),
            ];
        case Stage.openedTrapdoor:
            return [
                player => [Mood.angry, `Your highness, it's true about Glough I tell you! He's planning to take over RuneScape!`],
                king => [
                    Mood.neutral,
                    `I'm sorry Traveller but it's just not realistic. How could Glough, even with a gnome army, take over?`,
                ],
                player => [Mood.angry, `He plans to make a fleet of warships from the Grand Tree's wood!`],
                king => [
                    Mood.angry,
                    `That's enough Traveller! I've no time for make believe. The tree's still dying, I must get to the truth of this!`,
                ],
            ];
        case Stage.gotTwigs:
            return [
                king => [Mood.sad, `Please Traveller, take my advice and leave!`],
                ...twigsAgain(player),
                ...(owns(player, TRANSLATIONS) ? [] : lostBook(player, `The king gives you another translation book.`)),
            ];
        case Stage.foundPlans:
            return [
                player => [Mood.neutral, `Hi, your highness, did you think about what I said?`],
                king => [
                    Mood.neutral,
                    `Look, if you're right about Glough I would have him arrested but there's no reason for me to think he's lying.`,
                ],
                ...(player.inventory.has(PLANS) ? seesPlans(player) : []),
            ];
        case Stage.heardOfKey:
            return [
                player => [Mood.neutral, `Hello, your highness.`],
                king => [Mood.neutral, `Please Traveller, if the gnomes see me talking to you they'll revolt against me.`],
                player => [Mood.shock, `That's crazy!`],
                king => [
                    Mood.neutral,
                    `Glough's scared the whole town, he expects the humans to attack any day. He's even begun to recruit hundreds of gnome soldiers.`,
                ],
                player => [Mood.angry, `Don't you understand he's creating his own army?!`],
                king => [Mood.sad, `Please Traveller, leave before it's too late!`],
            ];
        case Stage.hasOrder:
            return [
                player => [Mood.angry, `King Narnode, I need to talk!`],
                king => [
                    Mood.shock,
                    `Traveller, what are you doing here?\nThe stronghold has been put on full alert!\nIt's not safe for you here!`,
                ],
                player => [Mood.angry, `Your highness, I believe Glough is killing the trees\nin order to make a mass fleet of warships!`],
                king => [Mood.angry, `That's an absurd accusation!`],
                player => [Mood.angry, `His hatred for humanity is stronger than you know!`],
                king => [
                    Mood.angry,
                    `That's enough Traveller, you sound as paranoid as him!\nTraveller please leave!\nIt's bad enough having one human locked up.`,
                ],
            ];
        case Stage.outOfPrison:
            return [king => [Mood.sad, `Glough is looking for you! Leave on the glider now before it's too late!`]];
        case Stage.foundJournal:
            return isUpstairs
                ? doubtsGlough(player)
                : [
                      player => [Mood.sad, `Your highness! I'm concerned about Glough!`],
                      king => [
                          Mood.quiz,
                          `Why? Don't worry about him now the culprit has been caught. I'm sure Glough's resentment of humans will pass with time.`,
                      ],
                      player => [Mood.sad, `I'm not so sure.`],
                      king => [Mood.neutral, `If you're really concerned speak to him.`],
                  ];
        case Stage.heardPrisoner:
            return [
                king => [Mood.neutral, `Hello Traveller. So, did you speak to the culprit?`],
                player => [Mood.neutral, `Yes I did and something's not right!`],
                king => [Mood.confused, `What do you mean?`],
                player => [Mood.neutral, `The prisoner said he was paid by Glough to get the Daconia stones!`],
                king => [Mood.angry, `That's absurd! He's just trying to save himself!`],
                king => [
                    Mood.neutral,
                    `Since Glough's wife died he's been a little strange.\nHe would never wrongly imprison someone though!\nNow that the culprit is locked up we can relax.\nIt's sad but I think Glough was right.`,
                ],
                king => [Mood.sad, `Humans are planning to invade and wipe out the tree gnomes!`],
                player => [Mood.confused, `But why?`],
                king => [
                    Mood.neutral,
                    `Who knows? You may have to leave soon Traveller!\nI trust you but the local gnomes are getting paranoid.`,
                ],
            ];
        case Stage.maySeePrisoner:
            return [
                king => [
                    Mood.neutral,
                    `Hello Traveller. If you wish to talk to the prisoner go to the top of the tree, you'll find him there.`,
                ],
                player => [Mood.neutral, `Thanks.`],
            ];
        case Stage.toldGlough:
            return [
                player => [Mood.quiz, `Hello, your highness.\nHave you any news on the Daconia stones?`],
                king => [
                    Mood.neutral,
                    `It's OK Traveller, thanks to Glough!\nHe found a human sneaking around!\nHe had three Daconia rocks on him!`,
                ],
                player => [Mood.shock, `Wow! That was quick!`],
                king => [
                    Mood.neutral,
                    `Yes Glough really knows what he's doing.\nThe human has been detained until we know who else is involved.`,
                ],
                king => [Mood.sad, `Maybe Glough was right, maybe humans are invading!`],
                player => [Mood.sad, `I doubt it, can I speak to the prisoner?`],
                execute(() => goesFrom(player, Stage.toldGlough, Stage.maySeePrisoner)),
                king => [Mood.neutral, `Certainly. He's on the top level of the tree.\nBe careful, it's a long way down!`],
            ];
        case Stage.toldKing:
            return [
                king => [Mood.quiz, `Hello Traveller, did you speak to Glough?`],
                player => [Mood.neutral, `Not yet.`],
                king => [Mood.neutral, `OK. He lives just in front of the Grand Tree.\nLet me know when you've talked to him.`],
            ];
        case Stage.heardHazelmere:
            return [
                player => [Mood.neutral, `Hello again, your highness.`],
                king => [Mood.neutral, `Hello Traveller, did you speak to Hazelmere?`],
                player => [Mood.neutral, `Yes! I managed to find him.`],
                king => [Mood.quiz, `Do you understand what he said?`],
                options => [
                    `I think so!`,
                    [player => [Mood.happy, `I think so!`], king => [Mood.quiz, `So what did he say?`], leadTo(tellsWhatHeSaid)],
                    `No, I need to go back.`,
                    [
                        player => [Mood.neutral, `No, I need to go back.`],
                        ...givesAgain(player),
                        king => [Mood.scared, `Time is of the essence Traveller!`],
                    ],
                ],
            ];
        default:
            return [
                king => [Mood.neutral, `Traveler, any word from Hazelmere?`],
                player => [Mood.neutral, `Not yet.`],
                ...givesAgain(player),
                king => [
                    Mood.neutral,
                    `Hazelmere lives on an island just south of the Khazard Fight Arena. Give him the sample and translate his reply.`,
                ],
                king => [Mood.sad, `I just hope he can help us in our hour of need!`],
            ];
    }
};

/** Up at the prison he has a word for whoever he has just let out, and in his hall none for whoever comes from the demon. */
const hasNoWord = (player: Player, king: Npc): boolean => {
    const stage = stageOf(player);
    const isUpstairs = king.position.level > 0;
    return (isUpstairs && stage !== Stage.foundJournal && stage !== Stage.outOfPrison) || (stage === Stage.beatDemon && !isBelow(player));
};

export const talkToKing = async ({ player, npc: king }: NpcInteractionAction): Promise<void> => {
    if (hasNoWord(player, king)) {
        player.sendMessage("The King doesn't seem interested in talking.");
        return;
    }
    switch (stageOf(player)) {
        case Stage.notStarted:
            await (isBelow(king) ? tellsOfRoots : meets)(player, king);
            return;
        case Stage.beatDemon:
            await hearsOfDemon(player, king);
            return;
        default:
            await dialogue([player, { npc: king, key: 'king' }], says(player, king.position.level > 0));
    }
};
