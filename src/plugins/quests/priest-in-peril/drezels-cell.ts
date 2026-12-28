import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import {
    BLESSED_WATER,
    BUCKET,
    BUCKET_OF_WATER,
    DREZEL,
    GOLDEN_KEY,
    IRON_KEY,
    MURKY_WATER,
    Stage,
    nothingInteresting,
    setStage,
    stageOf,
} from './stages';

/**
 * Drezel in his cell on the temple's top floor, the door he is talked to through, and the vampire's coffin: Lost City 377's
 * trapped_drezel.rs2 and vampire_coffin.rs2, with the words of Nhgp_fe9Ld4 (9 March 2013) where they differ.
 */
const DOOR_OPEN = 3464;
/** As on SkUOcFQUtMo (3 March 2013), 22:43 to 23:38. */
const IRON_DOOR_OPEN = 'rs:sound/iron_door_open';
/** throw_bucketofwater. */
const THROW_WATER = 1077;
/**
 * Heard on SkUOcFQUtMo (3 March 2013), 23:05. Nothing is drawn on the coffin, though the cache has a graphic for it (272):
 * Tdac7gIa-kA (8:11) and _YOX1OcqCvI (5:05) show it bare.
 */
const POUR = 'rs:sound/holy_water_pour';

type Label = 'start' | 'tellMe' | 'noTime' | 'yes' | 'no';

/** Whether he told the river's tale or not: GBVtthRFDoQ (5 March 2013), 4:22 to 4:25, has him ask it after "You're right, we don't." too. */
// UNVERIFIED (CQ-101): that he did so in 2006: Lost City 377 ends the talk there. He does on a film of 18 April 2007 (_YOX1OcqCvI, 3:10) as well.
const willYouAidMe = (goTo: GoTo<Label>): DialogueTree => [
    drezel => [Mood.quiz, `So what do you say adventurer? Will you aid me and all of Misthalin in foiling this Zamorakian plot?`],
    options => [`Yes.`, [goTo('yes')], `No.`, [goTo('no')]],
];

const firstMeeting = (player: Player) => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Hello.`],
        drezel => [
            Mood.shock,
            `Oh! You do not appear to be one of those Zamorakians who imprisoned me here! Who are you and why are you here?`,
        ],
        player => [
            Mood.neutral,
            `My name's ${player.displayName}. King Roald sent me to find out what was going on at the temple. I take it you are Drezel?`,
        ],
        drezel => [
            Mood.happy,
            `That is right! Oh, praise be to Saradomin! All is not yet lost! I feared that when those Zamorakians attacked this place and imprisoned`,
        ],
        drezel => [
            Mood.happy,
            `me up here, Misthalin would be doomed! If they should manage to desecrate the holy river Salve we would be defenceless against Morytania!`,
        ],
        player => [Mood.neutral, `How is a river a good defence then?`],
        drezel => [Mood.happy, `Well, it is a long tale, and I am not sure we have time!`],
        options => [`Tell me anyway.`, [goTo('tellMe')], `You're right, we don't.`, [goTo('noTime')]],
    ],
    tellMe: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Tell me anyway. I'd like to know the full facts before acting any further.`],
        drezel => [
            Mood.neutral,
            `Ah, Saradomin has granted you wisdom I see. Well, the story of the river Salve and of how it protects Misthalin is the story of this temple,`,
        ],
        drezel => [
            Mood.neutral,
            `and of the seven warrior priests who died here long ago, from whom I am descended. Once long ago Misthalin did not have the borders that`,
        ],
        drezel => [
            Mood.neutral,
            `it currently does. This entire area, as far West as Varrock itself was under the control of an evil god. There was frequent skirmishing`,
        ],
        drezel => [
            Mood.neutral,
            `along the borders, as the brave heroes of Varrock fought to keep the evil creatures that now are trapped on the eastern side of the River Salve from over running`,
        ],
        drezel => [
            Mood.neutral,
            `the human encampments, who worshipped Saradomin. Then one day, Saradomin himself appeared to one of our mighty heroes, whose name has been forgotten by history,`,
        ],
        drezel => [
            Mood.neutral,
            `and told him that should we be able to take the pass that this temple now stands in, Saradomin would use his power to bless this river, and make it`,
        ],
        drezel => [
            Mood.neutral,
            `impassable to all creatures with evil in their hearts. This unknown hero grouped together all of the mightiest fighters whose hearts were pure`,
        ],
        drezel => [
            Mood.neutral,
            `that he could find, and the seven of them rode here to make a final stand. The enemies swarmed across the Salve but they did not yield.`,
        ],
        drezel => [
            Mood.neutral,
            `For ten days and nights they fought, never sleeping, never eating, fuelled by their desire to make the world a better place for humans to live.`,
        ],
        drezel => [
            Mood.neutral,
            `On the eleventh day they were to be joined by reinforcements from a neighbouring encampment, but when those reinforcements arrived all they found`,
        ],
        drezel => [
            Mood.neutral,
            `were the bodies of these seven brave but unknown heroes, surrounded by the piles of the dead creatures of evil that had tried to defeat them.`,
        ],
        drezel => [
            Mood.neutral,
            `The men were saddened at the loss of such pure and mighty warriors, yet their sacrifice had not been in vain; for the water of the Salve`,
        ],
        drezel => [
            Mood.neutral,
            `had indeed been filled with the power of Saradomin, and the evil creatures of Morytania were trapped beyond the river banks forever, by their own evil.`,
        ],
        drezel => [
            Mood.neutral,
            `In memory of this brave sacrifice my ancestors built this temple so that the land would always be free of the evil creatures`,
        ],
        drezel => [
            Mood.neutral,
            `who wish to destroy it, and laid the bodies of those brave warriors in tombs of honour below this temple with golden gifts on the tombs as marks of respect.`,
        ],
        drezel => [
            Mood.neutral,
            `They also built a statue on the river mouth so that all who might try and cross into Misthalin from Morytania would know that these lands are protected`,
        ],
        drezel => [
            Mood.neutral,
            `by the glory of Saradomin and that good will always defeat evil, no matter how the odds are stacked against them.`,
        ],
        player => [
            Mood.quiz,
            `Ok, I can see how the river protects the border, but I can't see how anything could affect that from this temple.`,
        ],
        drezel => [
            Mood.neutral,
            `Well, as much as it saddens me to say so adventurer, Lord Saradomin's presence has not been felt on the land for many years now, and even`,
        ],
        drezel => [
            Mood.neutral,
            `though all true Saradominists know that he watches over us, his power upon the land is not as strong as it once was.`,
        ],
        drezel => [
            Mood.neutral,
            `I fear that should those Zamorakians somehow pollute the Salve and desecrate his blessing, his power might not be able to stop`,
        ],
        drezel => [Mood.neutral, `the army of evil that lurks to the east, longing for the opportunity to invade and destroy us all!`],
        ...willYouAidMe(goTo),
    ],
    noTime: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `You're right, we don't. It doesn't matter anyway.`],
        drezel => [
            Mood.neutral,
            `Well, let's just say if we cannot undo whatever damage has been done here, the entire land is in grave peril!`,
        ],
        ...willYouAidMe(goTo),
    ],
    yes: (): DialogueTree => [
        player => [Mood.neutral, `Yes, of course. Any threat to Misthalin must be neutralised immediately. So what can I do to help?`],
        drezel => [
            Mood.neutral,
            `Well, the immediate problem is that I am trapped in this cell. I know that the key to free me is nearby, for none of the Zamorakians`,
        ],
        drezel => [
            Mood.neutral,
            `who imprisoned me here were ever gone for long periods of time. Should you find the key however, as you may have noticed,`,
        ],
        drezel => [
            Mood.neutral,
            `there is a vampire in that coffin over there. I do not know how they managed to find it, but it is one of the ones that somehow`,
        ],
        drezel => [
            Mood.neutral,
            `survived the battle here all those years ago, and is by now quite, quite, mad. It has been trapped on this side of the river for centuries,`,
        ],
        drezel => [
            Mood.neutral,
            `and as those fiendish Zamorakians pointed out to me with delight, as a descendant of one of those who trapped it here, it will recognise`,
        ],
        drezel => [
            Mood.neutral,
            `the smell of my blood should I come anywhere near it. It will of course then wake up and kill me, very probably slowly and painfully.`,
        ],
        player => [Mood.quiz, `Maybe I could kill it somehow then while it is asleep?`],
        drezel => [
            Mood.neutral,
            `No adventurer, I do not think it would be wise for you to wake it at all. As I say, it is little more than a wild animal, and must`,
        ],
        drezel => [
            Mood.neutral,
            `be extremely powerful to have survived until today. I suspect your best chance would be to incapacitate it somehow.`,
        ],
        execute(() => setStage(player, Stage.findKey)),
        player => [Mood.neutral, `Okay, find the key to your cell, and do something about the vampire.`],
        drezel => [
            Mood.neutral,
            `When you have done both of those I will be able to inspect the damage which those Zamorakians have done to the purity of the Salve.`,
        ],
        drezel => [
            Mood.neutral,
            `Depending on the severity of the damage, I may require further assistance from you in restoring its purity.`,
        ],
        player => [Mood.neutral, `Okay, well first thing's first; let's get you out of here.`],
    ],
    no: (): DialogueTree => [
        player => [Mood.neutral, `No.`],
        drezel => [
            Mood.sad,
            `Oooooh... I knew it was too good to be true... Then leave me to my fate villain, there's no need to taunt me as well as keeping me imprisoned.`,
        ],
    ],
});

const EXCELLENT_TRY_IT = `Excellent work adventurer! Quickly, try it on the door, and see if it will free me!`;

const BLESS_THIS_WATER = `I have some water from the Salve. It seems to have been desecrated though. Do you think you could bless it for me?`;

/**
 * He is asked of the water before he hears of any key: GBVtthRFDoQ (5 March 2013), 7:26 to 7:31, with murky water and the iron key in the
 * pack.
 */
// RuneScape's transcript has his answer word for word as well, so August 2007 had it. Lost City 377 has no such words.
const lookingForTheKey = (player: Player): DialogueTree => [
    drezel => [Mood.neutral, `How goes it adventurer? Any luck in finding the key to the cell or a way of stopping the vampire yet?`],
    ...(player.inventory.has(MURKY_WATER)
        ? [
              player => [Mood.neutral, BLESS_THIS_WATER],
              drezel => [Mood.neutral, `Almost certainly adventurer, but not from inside here. You must first open my cell door!`],
          ]
        : player.inventory.has(IRON_KEY)
          ? [
                player => [Mood.neutral, `I have this key I took from one of the monuments underground.`],
                drezel => [Mood.happy, EXCELLENT_TRY_IT],
            ]
          : player.inventory.has(GOLDEN_KEY)
            ? [
                  player => [Mood.neutral, `I have this key I took from one of those Zamorakian monks!`],
                  drezel => [Mood.happy, EXCELLENT_TRY_IT],
              ]
            : [
                  player => [Mood.neutral, `No, not yet...`],
                  drezel => [
                      Mood.happy,
                      `Well don't give up adventurer! That key MUST be around here somewhere! I know none of those Zamorakians ever got very far from this building!`,
                  ],
                  player => [Mood.neutral, `How do you know that?`],
                  drezel => [
                      Mood.happy,
                      `I could hear them laughing about some gullible fool that they tricked into killing the guard dog at the monument.`,
                  ],
                  player => [Mood.neutral, `Oh.`],
                  drezel => [
                      Mood.happy,
                      `Honestly, what kind of idiot would go around killing things just because a stranger told them to? What kind of oafish, numb-skulled, dim-witted,`,
                  ],
                  player => [Mood.neutral, `Okay, OKAY, I get the picture!`],
              ]),
];

const swapBucket = (player: Player, from: string, to: string): void => {
    const slot = player.inventory.findIndex(gameId(from));
    if (slot !== -1) {
        player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    }
};

const blessWater = (player: Player): DialogueTree => [
    player => [Mood.neutral, BLESS_THIS_WATER],
    drezel => [Mood.neutral, `Yes, good thinking adventurer! Give it to me, I will bless it!`],
    execute(() => {
        if (player.inventory.has(MURKY_WATER)) {
            player.sendMessage('The priest blesses the water for you.');
            swapBucket(player, MURKY_WATER, BLESSED_WATER);
        }
    }),
];

const cellUnlocked = (player: Player): DialogueTree => [
    player => [Mood.neutral, `The key fitted the lock! You're free to leave now!`],
    drezel => [Mood.happy, `Well excellent work adventurer! Unfortunately, as you know, I cannot risk waking that vampire in the coffin.`],
    ...(player.inventory.has(BLESSED_WATER)
        ? [
              player => [
                  Mood.quiz,
                  `I have some blessed water from the Salve in this bucket. Do you think it would help against that vampire?`,
              ],
              drezel => [
                  Mood.neutral,
                  `Yes! Great idea! If his coffin is doused in the blessed water he will be unable to leave it! Use it on his coffin, quickly!`,
              ],
          ]
        : player.inventory.has(MURKY_WATER)
          ? blessWater(player)
          : [
                player => [Mood.neutral, `Do you have any ideas about dealing with the vampire?`],
                drezel => [
                    Mood.neutral,
                    // UNVERIFIED (CQ-101): Tdac7gIa-kA (6 March 2013), 7:06; Lost City 377 has "vampyre"
                    `Well, the water of the Salve should still have enough power to work against the vampire despite what those Zamorakians might have done to it...`,
                ],
                drezel => [Mood.neutral, `Maybe you should try and get hold of some from somewhere?`],
            ]),
];

const coffinSealed = (player: Player): DialogueTree => [
    player => [
        Mood.neutral,
        `I poured the blessed water over the vampires coffin. I think that should trap him in there long enough for you to escape.`,
    ],
    execute(() => setStage(player, Stage.meetBelow)),
    drezel => [
        Mood.neutral,
        `Excellent work adventurer! I am free at last! Let me ensure that evil vampire is trapped for good. I will meet you down by the monument.`,
    ],
    drezel => [
        Mood.neutral,
        `Look for me down there, I need to assess what damage has been done to our holy barrier by those evil Zamorakians!`,
    ],
];

const meetMeBelow: DialogueTree = [
    drezel => [
        Mood.neutral,
        `I will meet you downstairs by the monuments. I must see what damage has been done. Meet me there, I fear I may require more of your assistance.`,
    ],
    player => [Mood.neutral, `Okay.`],
];

/** Talked to face to face, which takes his cell unlocked: the bars keep everybody else from him. */
export const talkToDrezelInCell: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage < Stage.unlockedCell) {
        return;
    }
    const tree = stage === Stage.unlockedCell ? cellUnlocked(player) : stage === Stage.pouredWater ? coffinSealed(player) : meetMeBelow;
    await dialogue([player, { npc, key: 'drezel' }], tree);
};

export const waterOnDrezel: itemOnNpcActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'drezel' }], blessWater(player));
};

/** npc_find(coord, …, 5, 0): how near he has to be to answer through the door. */
const HEARS_WITHIN = 5;

/** Drezel himself, who speaks through his door as to anybody before him; his head alone when he is not there. */
const drezelInHisCell = (player: Player): Npc | string =>
    activeWorld
        .findNpcsByKey(DREZEL, player.instance.instanceId)
        .find(
            npc =>
                npc.exists &&
                npc.position.level === player.position.level &&
                npc.position.withinInteractionDistance(player.position, HEARS_WITHIN),
        ) ?? DREZEL;

/** The cell door: through it once it is unlocked, and always out of the cell. */
export const openCellDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && stageOf(player) < Stage.unlockedCell) {
        player.sendMessage('The door is securely locked shut.');
        return;
    }
    await walkThroughDoor(player, object, DOOR_OPEN, entering, { sound: IRON_DOOR_OPEN });
};

export const talkThroughCellDoor: objectInteractionActionHandler = async action => {
    const { player } = action;
    const stage = stageOf(player);
    if (stage >= Stage.unlockedCell) {
        await openCellDoor(action);
    } else if (stage === Stage.findKey) {
        await dialogue([player, { npc: drezelInHisCell(player), key: 'drezel' }], lookingForTheKey(player));
    } else if (stage === Stage.returnToDrezel) {
        await converse([player, { npc: drezelInHisCell(player), key: 'drezel' }], firstMeeting(player), 'start');
    } else {
        nothingInteresting(player);
    }
};

export const keyOnCellDoor: itemOnObjectActionHandler = async ({ player, object, item }) => {
    if (item.itemId === gameId(GOLDEN_KEY)) {
        player.sendMessage('The key is a similar size to the lock, but does not fit.');
        return;
    }
    if (stageOf(player) !== Stage.findKey || player.removeFirstItem(IRON_KEY) === -1) {
        nothingInteresting(player);
        return;
    }
    setStage(player, Stage.unlockedCell);
    player.sendMessage('You unlock the cell door.');
    if (
        await dialogue(
            [player, { npc: drezelInHisCell(player), key: 'drezel' }],
            [drezel => [Mood.happy, `Oh! Thank you! You have found the key!`]],
        )
    ) {
        await walkThroughDoor(player, object, DOOR_OPEN, onDoorAxis(player, object), { sound: IRON_DOOR_OPEN });
    }
};

export const openCoffin: objectInteractionActionHandler = async ({ player }) => {
    const sealed = stageOf(player) >= Stage.pouredWater;
    await dialogue(
        [player],
        [
            player => [
                Mood.confused,
                sealed
                    ? `The vampire should be dealt with. I'd still best not risk it though.`
                    : `It sounds like there's something alive inside it. I don't think it would be a very good idea to open it...`,
            ],
        ],
    );
};

export const waterOnCoffin: itemOnObjectActionHandler = async ({ player, item }) => {
    if (item.itemId === gameId(BUCKET_OF_WATER)) {
        await dialogue([player], [player => [Mood.neutral, `I don't think pouring normal water on the coffin is going to help...`]]);
        return;
    }
    if (item.itemId === gameId(MURKY_WATER)) {
        await dialogue(
            [player],
            [
                player => [
                    Mood.neutral,
                    `This water doesn't look particularly holy to me... I think I'd better check with the priest first.`,
                ],
            ],
        );
        return;
    }
    if (stageOf(player) !== Stage.unlockedCell) {
        nothingInteresting(player);
        return;
    }
    setStage(player, Stage.pouredWater);
    player.sendMessage('You pour the blessed water over the coffin...');
    player.playAnimation(THROW_WATER);
    player.playSound(POUR);
    swapBucket(player, BLESSED_WATER, BUCKET);
};
