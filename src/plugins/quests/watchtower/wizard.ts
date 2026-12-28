import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { ALL_SHAMANS, type BitName, Stage, countOf, has, isDone, note, reaches, stageOf, stateOf } from './stages';
import { type AtItsEnd, talksWith } from './talk';
import {
    ARMOUR,
    Crystal,
    DAGGER,
    EYE_PATCH,
    MAGIC_POTION,
    NAILS,
    OGRE_POTION,
    Part,
    RELIC,
    ROBE,
    SKAVID_MAP,
    SPELL_SCROLL,
    gives,
    holds,
    holdsAllCrystals,
    swaps,
} from './things';
import { beforeQuest, isNoEvidence, showsNails, whileSearching } from './wizard-first';

/** The wizard at the top of the tower, once he knows whose nails they are: watchtower_wizard.rs2. */
export const WIZARD = 'rs:watchtower_wizard';

const withTribes: DialogueTree = [
    npc => [Mood.happy, `How's it going?`],
    options => [
        `I am having difficulty with the tribes.`,
        [
            player => [Mood.sad, `I am having difficulty with the tribes.`],
            npc => [
                Mood.neutral,
                `Talk to them face to face\nand don't show any fear.\nMake sure you are rested and well fed,\nand fight the good fight!`,
            ],
        ],
        `I have everything under control.`,
        [
            player => [Mood.happy, `I have everything under control.`],
            npc => [Mood.neutral, `Good, good! I will expect the crystals back shortly then...`],
        ],
        `I have lost something the ogres gave to me.`,
        [
            player => [Mood.sad, `I have lost something the ogres gave to me.`],
            npc => [Mood.neutral, `Oh, deary me!\nWell, there's nothing I can do about it.\nYou will have to go back to them, I'm afraid.`],
        ],
    ],
];

const withRelic = (player: Player): DialogueTree => [
    npc => [Mood.happy, `Ah, the warrior returns.\nHave you found a way into Gu'Tanoth yet?`],
    player => [Mood.sad, `I can't get past the guards.`],
    npc => [
        Mood.neutral,
        `Well, ogres dislike others apart from their own kind. What you need is some form of proof of friendship, something to trick them into believing you're their friend.`,
    ],
    npc => [Mood.happy, `Which shouldn't be too hard, considering their intelligence.`],
    options => [
        `I have lost the relic you gave me.`,
        [
            player => [Mood.sad, `I have lost the relic you gave me.`],
            leadTo(() =>
                holds(player, RELIC)
                    ? [npc => [Mood.angry, `Have you gone mad? I can see you have it with you!`]]
                    : [
                          npc => [
                              Mood.neutral,
                              `What? Lost the relic? How careless!\nIt's a good job I copied its design, then!\nYou can take this copy instead - it's just as good.`,
                          ],
                          execute(() => gives(player, RELIC)),
                          item => [RELIC, `The wizard gives you another statue.`],
                      ],
            ),
        ],
        `I will find my way in, no problem.`,
        [player => [Mood.happy, `I will find my way in, no problem.`], npc => [Mood.happy, `Yes, I'm sure you will... Good luck!`]],
    ],
];

const inCity: DialogueTree = [
    npc => [Mood.neutral, `How are you doing with the ogres?`],
    player => [Mood.happy, `I have gained entry to the city!`],
    npc => [Mood.happy, `Already? Excellent!`],
    player => [Mood.confused, `I still can't navigate the skavid caves.`],
    npc => [Mood.neutral, `You need a map of some kind...\nI bet one of the ogres has one.`],
    player => [Mood.neutral, `Okay thanks, I'll go and find out.`],
];

const withRiddle: DialogueTree = [
    npc => [Mood.happy, `How are you doing?`],
    options => [
        `Some of the city guards have set me a puzzle.`,
        [
            // Without its full stop, as Lost City has it
            player => [Mood.neutral, `Some of the city guards have set me a puzzle`],
            npc => [Mood.confused, `Ummm, is that so?\nI can't help you there, I never was much good at puzzles.`],
        ],
        `Can you tell me more about the city?`,
        [
            player => [Mood.neutral, `Can you tell me more about the city?`],
            npc => [
                Mood.neutral,
                `Yes indeed, this city is very ancient.\nIt's not clear whether the ogres actually constructed it,\nor whether they took it over from another race.`,
            ],
            npc => [Mood.neutral, `What I can tell you is that the whole city is controlled\nby a group of ogre shamans.`],
            player => [Mood.confused, `Ogre Shamans?`],
            npc => [Mood.angry, `Indeed, these ogres have harnessed the black arts.\nThey wield great power.`],
            player => [Mood.neutral, `They sounds nasty!`],
            npc => [Mood.neutral, `Indeed they are, but you must confront them\nto break the power of the ogres. They MUST be beaten!`],
            options => [
                `But I'm scared of those shamans!`,
                [
                    player => [Mood.confused, `But I'm scared of those shamans!`],
                    npc => [Mood.sad, `Scared? To get this far and to falter now... Perchance, you are not ready for the final challenge?`],
                ],
                `Leave it to me, I fear no ogre!`,
                [
                    player => [Mood.happy, `Leave it to me, I fear no ogre!`],
                    npc => [Mood.happy, `That's the spirit! May your search prove fruitful.`],
                ],
            ],
        ],
    ],
];

const withMap: DialogueTree = [
    npc => [Mood.happy, `How is the quest going?`],
    player => [Mood.happy, `I have worked out the guard's puzzle.`],
    npc => [Mood.happy, `My, my! A wordsmith as well as a hero.`],
    options => [
        `I am still trying to navigate the skavid caves.`,
        [
            player => [Mood.confused, `I am still trying to navigate the skavid caves.`],
            npc => [Mood.neutral, `Take some illumination with you or else it will be dark.`],
        ],
        `I am trying to get into the shamans' cave.`,
        [
            player => [Mood.neutral, `I am trying to get into the shamans' cave.`],
            npc => [Mood.neutral, `Yes, it will be well guarded.\nHmmm, let me see...`],
            npc => [
                Mood.neutral,
                `Ah yes, I gather some ogres are allergic to certain herbs...\nNow what was it?\nIt had white berries and blue leaves.... I remember that!`,
            ],
            npc => [Mood.neutral, `You should try looking through some of the caves...`],
        ],
        `It is going well.`,
        [
            player => [Mood.happy, `It is going well.`],
            npc => [Mood.happy, `That's good to hear.\nWe are much closer to fixing the tower now.`],
        ],
    ],
];

const afterSkavids: DialogueTree = [
    npc => [Mood.happy, `Hello again. How do you fare?`],
    options => [
        `It goes well. I can now navigate the skavid caves.`,
        [
            player => [Mood.happy, `It goes well. I can now navigate the skavid caves.`],
            npc => [Mood.happy, `That is good news.\nLet me know if you find anything of interest.`],
        ],
        `I had a crystal but I lost it!`,
        [
            player => [Mood.sad, `I had a crystal, but I lost it!`],
            npc => [Mood.sad, `Oh no, well you had better go back there again then!`],
        ],
        `I am now ready for the shamans.`,
        [
            player => [Mood.happy, `I am now ready for the shamans.`],
            npc => [
                Mood.neutral,
                `Remember all I told you, you must distract the guard somehow.\nThe herbs with blue leaves and berries is what you are looking for.`,
            ],
            npc => [
                Mood.neutral,
                `This herb is very poisonous however, handle it carefully. Also, be on your guard in that cave. Who knows what monsters may be in that awful place...`,
            ],
        ],
    ],
];

const foundShamans = (player: Player): DialogueTree => [
    player => [Mood.sad, `I have found the cave of ogre shaman, but I cannot touch them!`],
    npc => [
        Mood.neutral,
        `That is because of their magical powers.\nWe must fight them with their own methods;\ndo not speak to them!\nI suggest a potion...`,
    ],
    npc => [
        Mood.neutral,
        `Collect a guam leaf, add jangerberries, then mix in some ground bat bones. You must return it to me before you use it, so that I can empower it with my magic.`,
    ],
    npc => [
        Mood.neutral,
        `Be very careful how you mix it as it is extremely volatile. Mixing ingredients of this type in the wrong order can cause explosions!`,
    ],
    npc => [
        Mood.neutral,
        `I hope you've been brushing up Herblore and Magic? I must warn you, only experienced magicians can use the potion. It is too dangerous in the hands of the unskilled.`,
    ],
    execute(() => reaches(player, Stage.knowsPotion)),
];

// --- The potion and his magic ---

const MUTTERS_FOR = 3;
/** What is taken for his magic comes back as the magic potion, whether or not its owner stays to hear the end of it. */
const putsMagicOn = async (player: Player, npc: Npc): Promise<void> => {
    if (!swaps(player, OGRE_POTION)) {
        return;
    }
    const comesBack = evenIfTheyLeave(player, () => {
        gives(player, MAGIC_POTION);
        reaches(player, Stage.hasPotion);
    });
    player.sendMessage('The wizard mutters strange words over the liquid...');
    const isThere = await waitsThere(player, MUTTERS_FOR);
    comesBack();
    if (isThere) {
        await talksWith(player, npc, () => [
            npc => [
                Mood.neutral,
                `Here it is - a dangerous substance.\nI must remind you that this potion can only be used\nif your magic ability is high enough.`,
            ],
        ]);
    }
};
const offersPotion = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => [
    player => [Mood.happy, `I have made the potion.`],
    npc => [Mood.happy, `That's great news; let me infuse it with magic...`],
    atItsEnd(() => putsMagicOn(player, npc)),
];

const wantsPotion = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => [
    npc => [Mood.neutral, `Any more news?`],
    leadTo(() =>
        holds(player, OGRE_POTION)
            ? offersPotion(player, npc, atItsEnd)
            : [
                  player => [Mood.quiz, `Can you tell me again what I need for the potion?`],
                  npc => [Mood.neutral, `Yes indeed, you need some guam leaves,\njangerberries and ground bat bones.`],
                  npc => [Mood.neutral, `Then the potion can be powered with magic\nand the ogre shaman can be destroyed.`],
              ],
    ),
];

// --- The four crystals ---

const hasAllCrystals = (player: Player): DialogueTree => [
    npc => [Mood.happy, `Magnificent!\nAt last you've brought all the crystals.`],
    npc => [
        Mood.happy,
        `Now the shield generator can be activated again.\nAnd, once again, Yanille will be safe\nfrom the threat of the ogres.`,
    ],
    execute(() => reaches(player, Stage.showedCrystals)),
    npc => [Mood.happy, `Throw the lever to activate the system...`],
];

const amongShamans = (player: Player): DialogueTree => [
    npc => [Mood.neutral, `Hello again.\nDid the potion work?`],
    leadTo(() => {
        if (countOf(player, 'shamans') < ALL_SHAMANS) {
            return [
                player => [Mood.neutral, `I am still working to rid us of the shamans...`],
                npc => [Mood.happy, `May you have success in your task.`],
            ];
        }
        return [
            player => [Mood.happy, `Indeed it did! I wiped out those ogre shamans!`],
            ...(holdsAllCrystals(player) ? hasAllCrystals(player) : crystalsWanting),
        ];
    }),
];
const crystalsWanting: DialogueTree = [
    options => [
        `I had another crystal but I lost it.`,
        [
            player => [Mood.sad, `I had another crystal but I lost it.`],
            npc => [
                Mood.neutral,
                `Dissappointing, dissappointing..\nWell there's not much I can do...\nYou had better go back and search the area again.`,
            ],
        ],
        `I am looking for another crystal.`,
        [
            player => [Mood.neutral, `I am looking for another crystal.`],
            npc => [
                Mood.neutral,
                `The rock of the shaman is the key.\nI understand their power is linked to it in some way.\nYou may need something heavy to crack this boulder...`,
            ],
        ],
        `I have found another crystal!`,
        [
            player => [Mood.happy, `I have found another crystal!`],
            npc => [Mood.happy, `Wonderful!\nShow it to me so I can confirm it's the real thing...`],
        ],
    ],
];

const afterQuest = (player: Player): DialogueTree => {
    if (stateOf(player).hasReadScroll) {
        return [npc => [Mood.happy, `Greetings, friend.\nI trust all is well with you?\nYanille is safe at last!`]];
    }
    return [
        npc => [Mood.happy, `Hello again adventurer.\nThanks again for your help in keeping us safe.`],
        options => [
            `I lost the scroll you gave me.`,
            [
                player => [Mood.sad, `I lost the scroll you gave me.`],
                leadTo(() =>
                    holds(player, SPELL_SCROLL)
                        ? [npc => [Mood.happy, `Ho, ho, ho! A comedian to the finish.\nThere it is, in your backpack!`]]
                        : [execute(() => gives(player, SPELL_SCROLL)), npc => [Mood.happy, `Never mind, have another...`]],
                ),
            ],
            `That's okay.`,
            [player => [Mood.happy, `That's okay.`], npc => [Mood.happy, `We are always in your debt...`]],
        ],
    ];
};

const talkAt = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
            return beforeQuest(player);
        case Stage.started:
            return whileSearching(player);
        case Stage.showedNails:
            return withTribes;
        case Stage.hasRelic:
            return withRelic(player);
        case Stage.gaveRelic:
            return inCity;
        case Stage.heardRiddle:
            return withRiddle;
        case Stage.solvedRiddle:
            return withMap;
        case Stage.hasSkavidCrystal:
            return afterSkavids;
        case Stage.fedNightshade:
            return foundShamans(player);
        case Stage.knowsPotion:
            return wantsPotion(player, npc, atItsEnd);
        case Stage.hasPotion:
            return amongShamans(player);
        case Stage.showedCrystals:
            return [npc => [Mood.neutral, `The system is not activated yet.\nThrow the switch to start it.`]];
        default:
            return afterQuest(player);
    }
};
export const talkToWizard = ({ player, npc }: NpcInteractionAction): Promise<void> =>
    talksWith(player, npc, atItsEnd => talkAt(player, npc, atItsEnd));

// --- What is held out to him ---

const KEEP_SEARCHING: DialogueTree = [
    npc => [
        Mood.neutral,
        `Keep searching for the others.\nIf you've dropped any,\nthen you will need to go back to where you got it from.`,
    ],
];
const CRYSTAL_SHOWN: Record<string, DialogueTree> = {
    [Crystal.grew]: [
        player => [Mood.happy, `Wizard, look what I have found.`],
        npc => [Mood.happy, `Well done, well done!\nThat's a crystal found!\nYou are clever;\nhold onto it until you have all four.`],
    ],
    [Crystal.skavid]: [
        player => [Mood.happy, `Here is another crystal.`],
        npc => [Mood.happy, `Superb!\nKeep up the good work\nHold onto it until you have all four...`],
    ],
    [Crystal.shaman]: [
        player => [Mood.happy, `Wizard, I have found another crystal.`],
        npc => [
            Mood.happy,
            `I must say I'm impressed.\nMay Saradomin speed you in finding them all.\nHold onto it until you have all four...`,
        ],
    ],
    [Crystal.rock]: [npc => [Mood.happy, `Well done! Well done!`]],
};
const showsCrystal = (player: Player, key: string): DialogueTree => {
    if (stageOf(player) >= Stage.showedCrystals) {
        return [npc => [Mood.confused, `More crystals?\nI don't need any more now...`]];
    }
    const isLast = holdsAllCrystals(player) && stageOf(player) === Stage.hasPotion;
    return [
        ...CRYSTAL_SHOWN[key],
        ...(isLast ? ([player => [Mood.happy, `This is the last one.`], ...hasAllCrystals(player)] as DialogueTree) : KEEP_SEARCHING),
    ];
};

const PART_SHOWN: Record<string, { bit: BitName; says: string; answer: string }> = {
    [Part.og]: { bit: 'partOfOg', says: `I had this given to me...`, answer: `It's part of an ogre relic.` },
    [Part.grew]: { bit: 'partOfGrew', says: `I got given this by an ogre...`, answer: `Good good, a part of an ogre relic.` },
    [Part.toban]: { bit: 'partOfToban', says: `An ogre gave me this...`, answer: `Ah, it's part of an old ogre statue.` },
};
/** The part taken and what comes of it, together: the last of the three is the relic. */
const takesPart = (player: Player, key: string, bit: BitName): DialogueTree => {
    if (!swaps(player, key)) {
        return [];
    }
    note(player, bit);
    if (!has(player, 'partOfOg', 'partOfGrew', 'partOfToban')) {
        return [npc => [Mood.neutral, `There may be more parts to find...\nI'll keep this for later.`]];
    }
    gives(player, RELIC);
    reaches(player, Stage.hasRelic);
    return [
        npc => [Mood.happy, `Excellent! That seems to be all the pieces.\nNow I can assemble it...`],
        npc => [Mood.neutral, `Hmm, yes it is as I thought...\nA statue symbolising an ogre warrior of old.`],
        npc => [Mood.happy, `Well, if you ever wanted to make friends with an ogre, then this is the item to have!`],
        item => [RELIC, `The wizard gives you a complete statue.`],
    ];
};
const showsPart = (player: Player, key: string): DialogueTree => {
    const { bit, says, answer } = PART_SHOWN[key];
    return [
        player => [Mood.neutral, says],
        ...(has(player, bit)
            ? ([npc => [Mood.confused, `I already have that part...`]] as DialogueTree)
            : ([npc => [Mood.neutral, answer], leadTo(() => takesPart(player, key, bit))] as DialogueTree)),
    ];
};

const showsPotion = (player: Player, npc: Npc, atItsEnd: AtItsEnd): DialogueTree =>
    isDone(player)
        ? [
              npc => [Mood.confused, `Another potion?\nOoo no, I don't think so...`],
              npc => [
                  Mood.neutral,
                  `I can't let you use this now, it's just too dangerous.\nI'd better take it from you before you injure yourself.`,
              ],
              execute(() => swaps(player, OGRE_POTION)),
          ]
        : offersPotion(player, npc, atItsEnd);

const EVIDENCE = [NAILS, ROBE, ARMOUR, EYE_PATCH, DAGGER];
const UNFINISHED = ['rs:vial:2389', 'rs:vial:2390'];
const isOneOf = (keys: readonly string[], itemId: number): string | undefined => keys.find(key => gameId(key) === itemId);

export const holdsOut = async ({ player, npc, item: { itemId } }: ItemOnNpcAction): Promise<void> => {
    const evidence = isOneOf(EVIDENCE, itemId);
    if (evidence && stageOf(player) !== Stage.started) {
        player.sendMessage('The wizard has no more need for evidence.');
        return;
    }
    const crystal = isOneOf(Object.values(Crystal), itemId);
    const part = isOneOf(Object.values(Part), itemId);
    const answer = (atItsEnd: AtItsEnd): DialogueTree | undefined => {
        if (evidence) {
            return evidence === NAILS ? showsNails(player) : isNoEvidence;
        }
        if (crystal) {
            return showsCrystal(player, crystal);
        }
        if (part) {
            return showsPart(player, part);
        }
        if (isOneOf(UNFINISHED, itemId)) {
            return [npc => [Mood.confused, `No, no. The potion is not complete yet.`]];
        }
        switch (itemId) {
            case gameId(RELIC):
                return [player => [Mood.confused, `What is this?`], npc => [Mood.confused, `It is the ogre statue I finished for you.`]];
            case gameId(SKAVID_MAP):
                return [
                    npc => [
                        Mood.happy,
                        `Well, well - a map!\nIndeed, this shows the paths into the skavid caves,\nso you can go in there.`,
                    ],
                ];
            case gameId(OGRE_POTION):
                return showsPotion(player, npc, atItsEnd);
            case gameId(MAGIC_POTION):
                return [npc => [Mood.confused, `Yes, that is the potion I enchanted for you.\nGo and use it now...`]];
            default:
                return undefined;
        }
    };
    if (answer(() => () => undefined)) {
        await talksWith(player, npc, atItsEnd => answer(atItsEnd)!);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};
