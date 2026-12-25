import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { teleportToEssenceMine } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { takeExactly } from '@plugins/travel/fare';
import { QUEST_ID, Stage, ownsAnywhere, stageOf } from './stages';

/**
 * Sedridor, the head wizard, in the Wizards' Tower's basement: 2004scape's sedridor.rs2, line for line. Each 2004scape
 * `chatnpc` is one page here; its `|` line breaks are left to the dialogue's own wrapping.
 */
const TALISMAN = 'rs:air_talisman';
const PACKAGE = 'rs:research_package';
const NOTES = 'rs:notes';

const lookingAround: DialogueTree = [
    player => [Mood.neutral, `Nothing thanks, I'm just looking around.`],
    wizard => [
        Mood.confused,
        `Well, take care adventurer. You stand on the ruins of the destroyed Wizards' Tower. Strange and powerful magicks lurk here.`,
    ],
];

const leaveYouToIt: DialogueTree = [player => [Mood.neutral, `Ok, well I'll leave you to it.`]];

const whatAreYouDoing: DialogueTree = [
    player => [Mood.quiz, `What are you doing down here?`],
    wizard => [
        Mood.neutral,
        `That is indeed a good question. Here in the cellar of the Wizards' Tower you find the remains of the old Wizards' Tower, destroyed by fire`,
    ],
    wizard => [
        Mood.neutral,
        `many years past by the treachery of the Zamorakians. Many mysteries were lost, which we try to find once more. By building this Tower on the remains of the old,`,
    ],
    wizard => [
        Mood.neutral,
        `we sought to show the world of our dedication to learning the mysteries of Magic. I am here searching through these fragments for knowledge from the artefacts from our past`,
    ],
    player => [Mood.neutral, `And have you found anything useful?`],
    wizard => [
        Mood.neutral,
        `Aaaah... that would be telling adventurer. Anything I have found I cannot speak freely of, for fear the treachery of the past might be repeated.`,
    ],
    options => [
        `Ok, well I'll leave you to it.`,
        leaveYouToIt,
        `What do you mean treachery?`,
        [
            wizard => [
                Mood.neutral,
                `Well, it is a long story from the past... Many years ago, this Wizards' Tower was a focus of great learning, as we mages studied together to try and learn the secrets behind`,
            ],
            wizard => [
                Mood.neutral,
                `the Rune Stones that allow us to use Magic. Who makes them? Where do they come from? How many types are there? What spells can they produce? All these questions and more are still unknown to us,`,
            ],
            wizard => [
                Mood.neutral,
                `but were once known to our ancestors. Legends tell us that in the past the mages who lived here could fashion Rune Stones almost at will, and as many as they desired.`,
            ],
            player => [Mood.neutral, `But they cannot anymore?`],
            wizard => [
                Mood.neutral,
                `No, unfortunately not. Many years past, the Wizards who follow Zamorak, the god of chaos, burned this Tower to the ground, and all who were inside.`,
            ],
            wizard => [
                Mood.neutral,
                `To this day we do not fully know why they did this terrible act, but all our research, all of our greatest magical minds were destroyed in one fell swoop.`,
            ],
            wizard => [
                Mood.neutral,
                `This is why I spend my time searching through these few remains we have left from the glorious old Tower. I hope someday to find something that will tell us once more of the mysteries of`,
            ],
            wizard => [
                Mood.neutral,
                `the runes that we use daily, which dwindle in supply with each use. Someday I hope we may once more create our own runes, and the Wizards' Tower will once more be a place of glory!`,
            ],
            ...leaveYouToIt,
        ],
    ],
];

/** The talisman is the key: Sedridor gives the package for Aubury (2004scape's head_wizard_incredible). */
const incredible = (player: Player): DialogueTree => [
    wizard => [Mood.shock, `Wow! This is... incredible!`],
    wizard => [
        Mood.shock,
        `Th-this talisman you brought me...! It is the last piece\nof the puzzle, I think! Finally! The legacy of our\nancestors... it will return to us once more!`,
    ],
    wizard => [
        Mood.neutral,
        `I need time to study this, ${player.displayName}. Can you please do me this task while I study this talisman you have brought me? In the mighty town of Varrock, which`,
    ],
    wizard => [
        Mood.neutral,
        `is located North East of here, there is a certain shop that sells magical runes. I have in this package all of the research I have done relating to the Rune Stones, and`,
    ],
    wizard => [
        Mood.neutral,
        `require somebody to take them to the shopkeeper so that he may share my research and offer me his insights. Do this thing for me, and bring back what he gives you,`,
    ],
    wizard => [
        Mood.neutral,
        // khWXGF8spNs (21 July 2007), 1:22, and gJPNBdiyTCA (18 May 2008), 2:49; Lost City 377 has a full stop
        `and if my suspicions are correct, I will let you into the knowledge of one of the greatest secrets this world has ever known! A secret so powerful that it destroyed the`,
    ],
    wizard => [
        Mood.neutral,
        `original Wizards' Tower all of those centuries\nago! My research, combined with this mysterious\ntalisman... I cannot believe the answer to\nthe mysteries is so close now!`,
    ],
    wizard => [Mood.neutral, `Do this thing for me ${player.displayName}. Be rewarded in a way you can never imagine.`],
    options => [
        `Yes, certainly.`,
        [
            player => [Mood.neutral, `Yes, certainly.`],
            wizard => [
                Mood.neutral,
                `Take this package, and head directly North\nfrom here, through Draynor village, until you reach\nthe Barbarian Village. Then head East from there\nuntil you reach Varrock.`,
            ],
            wizard => [
                Mood.neutral,
                `Once in Varrock, take this package to the owner of the rune shop. His name is Aubury. You may find it helpful to ask one of Varrock's citizens for directions,`,
            ],
            wizard => [
                Mood.neutral,
                `as Varrock can be a confusing place for the first time visitor. He will give you a special item - bring it back to me, and I shall show you the mystery of the runes...`,
            ],
            text => `The head wizard gives you a package.`,
            execute(() => {
                giveOrDrop(player, { itemId: gameId(PACKAGE), amount: 1 });
                player.setQuestProgress(QUEST_ID, Stage.receivedPackage);
            }),
            wizard => [Mood.neutral, `Best of luck with your quest, ${player.displayName}.`],
        ],
        `No, I'm busy.`,
        [
            player => [Mood.neutral, `No, I'm busy.`],
            wizard => [
                Mood.neutral,
                `As you wish adventurer. I will continue to study this talisman you have brought me. Return here if you find yourself with some spare time to help me.`,
            ],
        ],
    ],
];

/** Handing the talisman over, or finding it is not on the player (2004scape's seridor_3). */
const handOverTalisman = (player: Player): DialogueTree => {
    if (!player.inventory.has(TALISMAN)) {
        return [
            player => [Mood.neutral, `Ok, here you are.`],
            player => [Mood.confused, `...except I don't have it with me...`],
            wizard => [Mood.confused, `Hmmm? You are a very odd person. Come back again when you have found it.`],
        ];
    }
    return [
        player => [Mood.neutral, `Ok, here you are.`],
        execute(() => {
            takeExactly(player, [TALISMAN, 1]);
            player.setQuestProgress(QUEST_ID, Stage.givenTalisman);
        }),
        text => `You hand the Talisman to the wizard.`,
        ...incredible(player),
    ];
};

const lookingForTheHeadWizard = (player: Player): DialogueTree => [
    player => [Mood.quiz, `I'm looking for the head wizard.`],
    wizard => [Mood.quiz, `Oh, you are, are you?\nAnd just why would you be doing that?`],
    player => [
        Mood.neutral,
        `The Duke of Lumbridge sent me to find him. I have this weird talisman he found. He said the head wizard would be very interested in it.`,
    ],
    wizard => [
        Mood.neutral,
        `Did he now? HmmmMMMMMmmmmm.\nWell that IS interesting. Hand it over then adventurer,\nlet me see what all the hubbub about it is.\nJust some amulet I'll wager.`,
    ],
    options => [
        `Ok, here you are.`,
        handOverTalisman(player),
        `No, I'll only give it to the head wizard.`,
        [
            player => [Mood.neutral, `No, I'll only give it to the head wizard.`],
            wizard => [
                Mood.quiz,
                `Hmmm. Well, I admire your caution adventurer, perhaps I can prove myself? I will use my mental powers to discover...`,
            ],
            wizard => [Mood.neutral, `Your name is... ${player.displayName}!`],
            player => [Mood.shock, `You're right!`],
            wizard => [
                Mood.neutral,
                `Well I am head wizard you know! You don't get to my position without learning a few tricks along the way!`,
            ],
            wizard => [Mood.neutral, `So now I have proved myself to you why don't you hand over that talisman, hmm?`],
            ...handOverTalisman(player),
        ],
    ],
];

const deliveredYet = (player: Player): DialogueTree => [
    wizard => [
        Mood.neutral,
        `Ah, ${player.displayName}. How goes your quest? Have you delivered the research notes to my friend Aubury yet?`,
    ],
];

/**
 * "Wizard Sedridor casts a spell, that looks like a teleport, to retrieve a new research package" (the OSRS wiki's transcript of
 * 31 March 2021, before the quest was rewritten), between his two lines.
 *
 * UNVERIFIED (MR-12): that it is the cast of Teleother, which sends something and leaves the caster where he is, and that he speaks once
 * it is over: in a teleport of one's own (714) the caster shrinks away to nothing. A film or a recording of a package lost before 2022
 * would settle it.
 */
const FETCHES = { animation: 1818, graphic: { id: 343, height: 0, delay: 0 }, sound: 'rs:sound/tele_other_cast' };
/** The animation's 77 client cycles are over in the third tick. */
const RETRIEVING = 2;

const retrievesPackage = async (player: Player, wizard: Npc): Promise<void> => {
    player.interfaceState.closeAllSlots();
    wizard.playAnimation(FETCHES.animation);
    wizard.playGraphics(FETCHES.graphic);
    wizard.playSound(FETCHES.sound);
    if (!(await waitsThere(player, RETRIEVING))) {
        return;
    }
    await dialogue(
        [player, { npc: wizard, key: 'wizard' }],
        [
            wizard => [
                Mood.neutral,
                `Ok, I have retrieved it. Luckily it doesn't appear to have been damaged. Now please take it to Aubury, and try not to lose it again.`,
            ],
            execute(() => giveOrDrop(player, { itemId: gameId(PACKAGE), amount: 1 })),
        ],
    );
};

const packageOut = (player: Player, retrieves: () => void): DialogueTree =>
    ownsAnywhere(player, PACKAGE)
        ? [
              ...deliveredYet(player),
              player => [Mood.neutral, `Not yet...`],
              wizard => [
                  Mood.neutral,
                  `Well, please do so as soon as possible. Remember: to get to Varrock, head due North, through Draynor Village, around Draynor Manor, and then head East when`,
              ],
              wizard => [
                  Mood.neutral,
                  `you get to the Barbarian village. The man you seek is named Aubury, and he owns the rune shop there. It is vital he receives this package.`,
              ],
          ]
        : [
              player => [Mood.sad, `...I lost the package you gave me.`],
              wizard => [Mood.shock, `You WHAT?`],
              wizard => [
                  Mood.neutral,
                  `Tch, that was really very careless of you. Luckily as head wizard I have great powers, and will be able to teleport it back here without too much effort.`,
              ],
              execute(retrieves),
          ];

const packageDelivered = (player: Player): DialogueTree => [
    ...deliveredYet(player),
    player => [Mood.neutral, `Yes, I have.`],
    wizard => [Mood.quiz, `And did he give you anything in return?`],
    player => [Mood.confused, `No... he told me to go back after he'd had a quick look at the research you sent him.`],
    wizard => [Mood.confused, `I think perhaps you should go and speak to him again then, adventurer.`],
];

/** The secret of the runes, and the talisman back (2004scape's head_wizard_notes). Completion follows the dialogue. */
const theSecret: DialogueTree = [
    wizard => [
        Mood.neutral,
        `Well, before you hand them over to me, as you\nhave been nothing but truthful with me to this point,\nand I admire that in an adventurer, I will let you\ninto the secret of our research.`,
    ],
    wizard => [
        Mood.neutral,
        `Now as you may or may not know, many\ncenturies ago, the wizards at this Tower\nlearnt the secret of creating Rune Stones, which\nallowed us to cast Magic very easily.`,
    ],
    wizard => [
        Mood.neutral,
        // UNVERIFIED (CW-115): "the old days", and "this spell, I saw" further on, as on two films (khWXGF8spNs, 21 July 2007, 3:34 and 3:40;
        // gJPNBdiyTCA, 18 May 2008); Lost City 377 lacks "the" and the comma. A film of 2006 would settle it.
        `When this Tower was burnt down the secret of creating runes was lost to us for all time... except it wasn't. Some months ago, while searching these ruins for information from the old days,`,
    ],
    wizard => [
        Mood.neutral,
        `I came upon a scroll, almost destroyed, that detailed a magical rock deep in the icefields of the North, closed off from access by anything other than magical means.`,
    ],
    wizard => [
        Mood.neutral,
        `This rock was called the 'Rune Essence' by the\nmagicians who studied its powers. Apparently, by simply\nbreaking a chunk from it, a Rune Stone could be\nfashioned very quickly and easily at certain`,
    ],
    wizard => [
        Mood.neutral,
        `elemental altars that were scattered across the land\nback then. Now, this is an interesting little piece of\nhistory, but not much use to us as modern wizards\nwithout access to the Rune Essence,`,
    ],
    wizard => [
        Mood.neutral,
        `or these elemental altars. This is where you and\nAubury come into this story. A few weeks back,\nAubury discovered in a standard delivery of runes\nto his store, a parchment detailing a`,
    ],
    wizard => [
        Mood.neutral,
        `teleportation spell that he had never come across\nbefore. To his shock, when cast it took him to a\nstrange rock he had never encountered before...\nyet that felt strangely familiar...`,
    ],
    wizard => [
        Mood.neutral,
        `As I'm sure you have now guessed, he had discovered a portal leading to the mythical Rune Essence. As soon as he told me of this spell, I saw the importance of his find,`,
    ],
    wizard => [
        Mood.neutral,
        `for if we could but find the elemental altars spoken\nof in the ancient texts, we would once more be able\nto create runes as our ancestors had done! It would\nbe the saviour of the wizards' art!`,
    ],
    player => [Mood.neutral, `I'm still not sure how I fit into\nthis little story of yours...`],
    wizard => [
        Mood.neutral,
        `You haven't guessed? This talisman you brought me...\nit is the key to the elemental altar of air! When\nyou hold it next, it will direct you towards`,
    ],
    wizard => [
        Mood.neutral,
        `the entrance to the long forgotten Air Altar! By\nbringing pieces of the Rune Essence to the Air Temple,\nyou will be able to fashion your own Air Runes!`,
    ],
    wizard => [
        Mood.neutral,
        `And this is not all! By finding other talismans similar\nto this one, you will eventually be able to craft every\nrune that is available on this world! Just`,
    ],
    wizard => [
        Mood.neutral,
        `as our ancestors did! I cannot stress enough what a\nfind this is! Now, due to the risks involved of letting\nthis mighty power fall into the wrong hands`,
    ],
    wizard => [
        Mood.neutral,
        `I will keep the teleport skill to the Rune Essence\na closely guarded secret, shared only by myself\nand those Magic users around the world\nwhom I trust enough to keep it.`,
    ],
    wizard => [
        Mood.neutral,
        `This means that if any evil power should discover\nthe talismans required to enter the elemental\ntemples, we will be able to prevent their access\nto the Rune Essence and prevent`,
    ],
    wizard => [
        Mood.neutral,
        `tragedy befalling this world. I know not where the\ntemples are located, nor do I know where the talismans\nhave been scattered to in this land, but I now`,
    ],
    wizard => [
        Mood.neutral,
        `return your Air Talisman to you. Find the Air\nTemple, and you will be able to charge your Rune\nEssences to become Air Runes at will. Any time`,
    ],
    wizard => [
        Mood.neutral,
        `you wish to visit the Rune Essence, speak to me\nor Aubury and we will open a portal to that\nmystical place for you to visit.`,
    ],
    player => [Mood.neutral, `So only you and Aubury know the teleport\nspell to the Rune Essence?`],
    wizard => [
        Mood.neutral,
        `No... there are others... whom I will tell of your\nauthorisation to visit that place. When you speak\nto them, they will know you, and grant you\naccess to that place when asked.`,
    ],
    wizard => [
        Mood.neutral,
        `Use the Air Talisman to locate the air temple,\nand use any further talismans you find to locate\nthe other missing elemental temples.\nNow... my research notes please?`,
    ],
    text => `You hand the head wizard the research notes.\nHe hands you back the Air Talisman.`,
];

/**
 * Asking for the notes: lost (go back to Aubury), banked (fetch them), or carried, which tells the secret and hands
 * back the talisman. Returns whether the quest is done once the dialogue ends.
 */
const notesBack = (player: Player): { tree: DialogueTree; completes: () => boolean } => {
    let handedOver = false;
    const asked: DialogueTree = [
        ...deliveredYet(player),
        player => [Mood.neutral, `Yes, I have. He gave me some research notes\nto pass on to you.`],
        wizard => [Mood.neutral, `May I have his notes then?`],
    ];
    if (!ownsAnywhere(player, NOTES)) {
        return {
            tree: [
                ...asked,
                player => [Mood.neutral, `Uh... I kind of... lost them...`],
                wizard => [
                    Mood.neutral,
                    `You did? You are extremely careless aren't you? I suggest you go and speak to Aubury once more, with luck he will have made copies of his research.`,
                ],
            ],
            completes: () => false,
        };
    }
    if (!player.inventory.has(NOTES)) {
        return { tree: [...asked, player => [Mood.neutral, `Sure, I'll go and get them from the bank.`]], completes: () => false };
    }
    return {
        tree: [
            ...asked,
            player => [Mood.neutral, `Sure. I have them here.`],
            ...theSecret,
            execute(() => {
                if (player.removeFirstItem(NOTES) !== -1) {
                    player.giveItem(TALISMAN);
                    handedOver = true;
                }
            }),
        ],
        completes: () => handedOver,
    };
};

export const talkToSedridor: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const greeting: DialogueTree = [
        wizard => [Mood.neutral, `Welcome adventurer, to the world renowned\nWizards' Tower. How may I help you?`],
    ];
    let completes = () => false;
    let teleport = false;
    let retrieves = false;
    let rest: DialogueTree;

    if (stage === Stage.notStarted) {
        rest = [options => [`Nothing thanks, I'm just looking around.`, lookingAround, `What are you doing down here?`, whatAreYouDoing]];
    } else if (stage === Stage.started) {
        rest = [
            options => [
                `Nothing thanks, I'm just looking around.`,
                lookingAround,
                `What are you doing down here?`,
                whatAreYouDoing,
                `I'm looking for the head wizard.`,
                lookingForTheHeadWizard(player),
            ],
        ];
    } else if (stage === Stage.givenTalisman) {
        rest = incredible(player);
    } else if (stage === Stage.receivedPackage) {
        rest = packageOut(player, () => (retrieves = true));
    } else if (stage === Stage.givenPackage) {
        rest = packageDelivered(player);
    } else if (stage === Stage.receivedNotes) {
        const notes = notesBack(player);
        rest = notes.tree;
        completes = notes.completes;
    } else {
        rest = [
            options => [
                `Nothing thanks, I'm just looking around.`,
                lookingAround,
                `Can you teleport me to the Rune Essence?`,
                [player => [Mood.quiz, `Can you teleport me to the Rune Essence?`], execute(() => (teleport = true))],
            ],
        ];
    }

    await dialogue([player, { npc, key: 'wizard' }], [...greeting, ...rest]);

    if (completes()) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
    if (retrieves) {
        await retrievesPackage(player, npc);
    }
    if (teleport) {
        await teleportToEssenceMine(player, npc, 'sedridor');
    }
};

/** Using Aubury's notes on Sedridor at the stage he wants them asks for them, as talking does. */
export const notesOnSedridor = async (player: Player, npc: Npc): Promise<void> => {
    if (stageOf(player) !== Stage.receivedNotes) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const notes = notesBack(player);
    await dialogue([player, { npc, key: 'wizard' }], notes.tree);
    if (notes.completes()) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
