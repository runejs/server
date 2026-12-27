import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { JACKET, Stage, TROUSERS, goesFrom, stageOf } from './stages';

/**
 * Doctor Orbon in East Ardougne's church: Lost City 377's doctor_orbon.rs2, but for his talk before the quest, whose words are the OSRS wiki's
 * Transcript:Doctor Orbon (rev 15030261), with a word here and there otherwise.
 */
export const ORBON = 'rs:doctor_orbon';
const COINS = 'rs:coins';
const PRICE = 100;

const beforehand: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    orbon => [Mood.quiz, `How do you feel? No heavy flu, shivers, nausea or loss of appetite?`],
    player => [Mood.quiz, `Uh... no... I feel fine...`],
    orbon => [Mood.quiz, `How about nightmares then? Are you experiencing any problems with especially scary nightmares?`],
    player => [Mood.neutral, `No... not since I was young.`],
    orbon => [
        Mood.happy,
        `Good, good, I had to make sure. This plague really has an incredibly fast contagion rate. It spreads faster than the common cold!`,
    ],
    options => [
        `The plague? Tell me more.`,
        [
            player => [Mood.neutral, `The plague? Tell me more.`],
            orbon => [Mood.angry, `It came from the west somewhere. It is extremely quick spreading, and utterly deadly.`],
            player => [Mood.neutral, `What are the symptoms?`],
            orbon => [
                Mood.confused,
                `It varies slightly from case to case, but usually abnormal nightmares and flu-like symptoms, progressing as you succumb more.`,
            ],
            orbon => [
                Mood.confused,
                `Eventually it results in the presence of a thick black tar-like substance secreted from the nose and eyes.`,
            ],
            orbon => [Mood.sad, `Unfortunately if you reach this stage of infection then no one can save you.`],
        ],
        `Okay, I'll be careful.`,
        [
            player => [Mood.neutral, `Okay, I'll be careful.`],
            orbon => [Mood.happy, `You do that adventurer. You do not want to become infected by the plague.`],
        ],
    ],
];

const tooPoor: DialogueTree = [
    player => [Mood.neutral, `Oops, sorry, I don't have enough money.`],
    orbon => [Mood.happy, `That's ok. Just don't go near those sheep. When you can find the money come back here.`],
];
const buysSuit = (player: Player): void => {
    const purse = player.inventory.findIndex(gameId(COINS));
    const left = player.inventory.amountInStack(purse) - PRICE;
    player.inventory.set(purse, left > 0 ? { itemId: gameId(COINS), amount: left } : null);
    giveOrDrop(player, { itemId: gameId(JACKET), amount: 1 });
    giveOrDrop(player, { itemId: gameId(TROUSERS), amount: 1 });
    goesFrom(player, Stage.needsSuit, Stage.herdsSheep);
};
const takesIt: DialogueTree = [
    player => [Mood.happy, `Ok, I'll take it.`],
    leadTo(player =>
        player.inventory.amount(gameId(COINS)) < PRICE
            ? tooPoor
            : [
                  execute(() => buysSuit(player)),
                  text => `You give Doctor Orbon 100 coins.\nHe hands over a protective suit.`,
                  orbon => [Mood.neutral, `These should protect you from infection.`],
              ],
    ),
];

const offersSuit: DialogueTree = [
    player => [Mood.neutral, `Hi Doctor.`],
    player => [Mood.neutral, `I need to acquire some protective clothing so I can dispose of some diseased sheep.`],
    orbon => [
        Mood.neutral,
        `Protective clothing? I'm afraid I only have the one suit which I made myself to prevent infection from any contaminated patients I treat.`,
    ],
    orbon => [
        Mood.neutral,
        `I suppose I could sell you this one and make myself another, but it would cost you at least 100 gold so that I could afford a replacement.`,
    ],
    options => [
        `Ok, I'll take it.`,
        takesIt,
        `Sorry doc, that's too much.`,
        [
            player => [Mood.confused, `Sorry doc, that's too much.`],
            orbon => [Mood.neutral, `I'm afraid it will cost me that much to replace. I cannot possibly sell it for less.`],
        ],
    ],
];

const hurries: DialogueTree = [
    player => [Mood.neutral, `Hello again.`],
    orbon => [Mood.neutral, `Did you dispose of those infected sheep yet?`],
    player => [Mood.neutral, `Not yet.`],
    orbon => [Mood.angry, `You should hurry, they could infect the entire town in a matter of a few days!`],
];
const offersAnother: DialogueTree = [
    orbon => [
        Mood.neutral,
        `I notice you do not appear to have your protective clothing with you. Would you care to buy some more? Same price as before.`,
    ],
    options => [
        `Ok, I'll take it.`,
        takesIt,
        `No, I don't need anymore.`,
        [
            player => [Mood.neutral, `No, I don't need anymore.`],
            orbon => [Mood.neutral, `I suggest you go and retrieve your protective suit then. Trust me, you do not want to be infected.`],
        ],
    ],
];
const afterwards: DialogueTree = [orbon => [Mood.happy, `Well hello again. I hear you managed to dispose of those sheep. Good work.`]];

export const talkToOrbon = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'orbon' }], tree);
    switch (stageOf(player)) {
        case Stage.notStarted:
            await talks(beforehand);
            break;
        case Stage.needsSuit:
            await talks(offersSuit);
            break;
        case Stage.herdsSheep: {
            const hasSuit = player.hasItemOnPerson(JACKET) && player.hasItemOnPerson(TROUSERS);
            await talks(hasSuit ? hurries : [...hurries, ...offersAnother]);
            break;
        }
        default:
            await talks(afterwards);
    }
};
