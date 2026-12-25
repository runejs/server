import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { BLURITE_SWORD, PORTRAIT, QUEST_ID, Stage, carries, setStage, stageOf } from './stages';

/**
 * The squire in the courtyard of Falador's castle: 2004scape's squire.rs2 and quest_squire.rs2. He lost Sir Vyvin's
 * sword, starts the quest, tells of the portrait in Vyvin's cupboard, and takes the new sword. What he says to a clue
 * scroll is the treasure trails'.
 */

type Label = 'start' | 'angry' | 'findSoon' | 'vagueArea' | 'kingdomSwords' | 'newSword' | 'thingIs';

const VAGUE_AREA = 'Well, do you know the VAGUE AREA you lost it?';
const NEW_SWORD = 'I can make a new sword if you like...';
const KINGDOM_SWORDS = 'Well, the kingdom is fairly abundant with swords...';
const ANGRY = 'Is he angry?';
const FIND_SOON = 'Well, I hope you find it soon.';

const start = (player: Player): Parts<Label> => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        squire => [Mood.neutral, `Hello. I am the squire to Sir Vyvin.`],
        options => [
            `And how is life as a squire?`,
            [
                player => [Mood.quiz, `And how is life as a squire?`],
                squire => [
                    Mood.sad,
                    `Well, Sir Vyvin is a good guy to work for, however, I'm in a spot of trouble today. I've gone and lost Sir Vyvin's sword!`,
                ],
                options => [
                    `Do you know where you lost it?`,
                    [
                        player => [Mood.quiz, `Do you know where you lost it?`],
                        squire => [Mood.confused, `Well now, if I knew THAT it wouldn't be lost, now would it?`],
                        options => [
                            VAGUE_AREA,
                            [goTo('vagueArea')],
                            NEW_SWORD,
                            [goTo('newSword')],
                            KINGDOM_SWORDS,
                            [goTo('kingdomSwords')],
                            ANGRY,
                            [goTo('angry')],
                        ],
                    ],
                    NEW_SWORD,
                    [goTo('newSword')],
                    ANGRY,
                    [goTo('angry')],
                ],
            ],
            `Wouldn't you prefer to be a squire for me?`,
            [
                player => [Mood.quiz, `Wouldn't you prefer to be a squire for me?`],
                squire => [Mood.neutral, `No, sorry, I'm loyal to Sir Vyvin.`],
            ],
        ],
    ],
    angry: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Is he angry?`],
        squire => [
            Mood.sad,
            `He doesn't know yet. I was hoping I could think of something to do before he does find out, But I find myself at a loss.`,
        ],
        options => [
            VAGUE_AREA,
            [goTo('vagueArea')],
            NEW_SWORD,
            [goTo('newSword')],
            KINGDOM_SWORDS,
            [goTo('kingdomSwords')],
            FIND_SOON,
            [goTo('findSoon')],
        ],
    ],
    findSoon: (): DialogueTree => [
        player => [Mood.neutral, `Well, I hope you find it soon.`],
        squire => [
            Mood.sad,
            `Yes, me too. I'm not looking forward to telling Vyvin I've lost it. He's going to want it for the parade next week as well.`,
        ],
    ],
    vagueArea: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Well, do you know the VAGUE AREA you lost it in?`],
        squire => [
            Mood.sad,
            `No. I was carrying it for him all the way from where he had it stored in Lumbridge. It must have slipped from my pack during the trip, and you know what people are like these days...`,
        ],
        squire => [Mood.sad, `Someone will have just picked it up and kept it for themselves.`],
        options => [NEW_SWORD, [goTo('newSword')], KINGDOM_SWORDS, [goTo('kingdomSwords')], FIND_SOON, [goTo('findSoon')]],
    ],
    kingdomSwords: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Well, the kingdom is fairly abundant with swords...`],
        squire => [Mood.sad, `Yes. You can get bronze swords anywhere. But THIS isn't any old sword.`],
        goTo('thingIs'),
    ],
    newSword: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `I can make a new sword if you like...`],
        squire => [Mood.sad, `Thanks for the offer. I'd be surprised if you could though.`],
        goTo('thingIs'),
    ],
    thingIs: (goTo: GoTo<Label>): DialogueTree => [
        squire => [
            Mood.sad,
            `The thing is, this sword is a family heirloom. It has been passed down through Vyvin's family for five generations! It was originally made by the Imcando dwarves, who were`,
        ],
        squire => [Mood.sad, `a particularly skilled tribe of dwarven smiths. I doubt anyone could make it in the style they do.`],
        options => [
            `So would these dwarves make another one?`,
            [
                player => [Mood.quiz, `So would these dwarves make another one?`],
                squire => [
                    Mood.sad,
                    `I'm not a hundred percent sure the Imcando tribe exists anymore. I should think Reldo, the palace librarian in Varrock, will know; he has done a lot of research on the races of RuneScape.`,
                ],
                squire => [
                    Mood.quiz,
                    `I don't suppose you could try and track down the Imcando dwarves for me? I've got so much work to do...`,
                ],
                options => [
                    `Ok, I'll give it a go.`,
                    [
                        execute(() => setStage(player, Stage.started)),
                        player => [Mood.neutral, `Ok, I'll give it a go.`],
                        squire => [Mood.happy, `Thank you very much! As I say, the best place to start should be with Reldo...`],
                    ],
                    `No, I've got lots of mining work to do.`,
                    [
                        player => [Mood.neutral, `No. I've got lots of mining work to do.`],
                        squire => [Mood.sad, `Oh man... I'm in such trouble...`],
                    ],
                ],
            ],
            `Well I hope you find it soon.`,
            [goTo('findSoon')],
        ],
    ],
});

/**
 * @squire_status_report, at the blurite stage: the new sword carried, banked, worn, or still to be made. He takes every one that is in the pack,
 * and one that is worn, banked or dropped stays the player's: tip.it (31 July 2006, "Getting a second sword") and the RuneScape wiki (21 August
 * 2006). Lost City 377 has him take a single one, and first send the player to the bank for one that lies there.
 */
const swordReport = (player: Player): DialogueTree => {
    if (carries(player, BLURITE_SWORD)) {
        return [
            player => [Mood.happy, `I have retrieved your sword for you.`],
            squire => [Mood.happy, `Thank you, thank you, thank you! I was seriously worried I would have to own up to Sir Vyvin!`],
            text => `You give the sword to the squire.`,
            execute(() => {
                // Held still once the box is closed: the dialogue waited on the player
                if (takeItems(player, gameId(BLURITE_SWORD), player.inventory.amount(BLURITE_SWORD)) > 0) {
                    player.setQuestProgress(QUEST_ID, 'complete');
                }
            }),
        ];
    }
    if (player.bank.has(BLURITE_SWORD)) {
        return [
            player => [Mood.neutral, `I got a replacement sword made.`],
            squire => [Mood.happy, `Thank you! Can I have it?`],
            player => [Mood.neutral, `It's in my bank.`],
            squire => [Mood.angry, `Well could you go and get it for me then please? Quickly?`],
            player => [Mood.neutral, `Yeah, okay.`],
        ];
    }
    if (player.isItemEquipped(BLURITE_SWORD)) {
        return [
            player => [Mood.happy, `I have retrieved your sword for you.`],
            squire => [Mood.confused, `So can you un-equip it and hand it over to me now please?`],
        ];
    }
    return [player => [Mood.happy, `I've found a dwarf who will make the sword, I've just got to find the materials for it now!`]];
};

/** @squire_status_report: how the player is getting on, by stage. */
const statusReport = (player: Player, stage: number): DialogueTree => {
    if (stage === Stage.givenPie) {
        return [
            player => [
                Mood.happy,
                `I have found an Imcando Dwarf named Thurgo! I have given him Redberry pie, I hope he will help me now.`,
            ],
        ];
    }
    if (stage === Stage.spokenThurgo) {
        return [
            // UNVERIFIED (CW-115): "I've" and "try and get", on film (8dheLKtf_5o, 21 June 2007, 0:41 to 0:43); Lost City 377 has "I have" and
            // "try to get". A film of 2006 would settle it.
            player => [Mood.happy, `I've found an Imcando dwarf but he needs a picture of the sword before he can make it.`],
            squire => [
                Mood.confused,
                `A picture eh? Hmmm.... The only one I can think of is in a small portrait of Sir Vyvin's father... Sir Vyvin keeps it in a cupboard in his room I think.`,
            ],
            execute(() => setStage(player, Stage.lookingPortrait)),
            player => [Mood.neutral, `Ok, I'll try and get that then.`],
            squire => [Mood.confused, `Please don't let him catch you! He MUSTN'T know what happened!`],
        ];
    }
    if (stage === Stage.lookingPortrait) {
        return carries(player, PORTRAIT)
            ? [
                  player => [Mood.happy, `I have the picture, I'll just take it to the dwarf now!`],
                  squire => [Mood.confused, `Please hurry!`],
              ]
            : [
                  player => [Mood.sad, `I didn't get the picture yet...`],
                  squire => [Mood.sad, `Please try and get it quickly... I am scared Sir Vyvin will find out!`],
              ];
    }
    if (stage === Stage.lookingBlurite) {
        return swordReport(player);
    }
    return [
        // UNVERIFIED (CQ-96): 0FDhKi2PoLk (12 March 2013), 1:36; Lost City 377 has "I'm looking for Imcando dwarves to help me."
        player => [Mood.sad, `I'm still looking for Imcando dwarves to help me...`],
        squire => [Mood.sad, `Please try and find them quickly... I am scared Sir Vyvin will find out!`],
    ];
};

export const talkToSquire: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'squire' }];
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        await converse(participants, start(player), 'start');
        return;
    }
    if (stage === 'complete') {
        await dialogue(participants, [
            squire => [
                Mood.happy,
                `Hello friend! Many thanks for all of your help! Vyvin never even realised it was a different sword, and I still have my job!`,
            ],
        ]);
        return;
    }
    await dialogue(participants, [squire => [Mood.quiz, `So how are you doing getting a sword?`], ...statusReport(player, stage)]);
};
