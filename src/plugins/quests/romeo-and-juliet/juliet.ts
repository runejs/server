import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { JULIET_CUTSCENE } from './cutscenes';
import { CADAVA_POTION, MESSAGE, QUEST_ID, Stage, carries, carriesOrBanks, stageOf } from './stages';

/**
 * Juliet on her father's upper floor: 2009scape's JulietDialogue, 2004scape's moods where it has the line. While she lies in
 * the crypt the player does not see her there: the world's Juliet is 3323, whom varbit 1838 hides from that player alone
 * (romeo-and-juliet.plugin.ts). Her lines for that stage are 2009scape's, which hides her too: nobody
 * can click her to hear them.
 */

const givesMessage = (player: Player, npc: Npc): DialogueTree => [
    execute(() => {
        giveOrDrop(player, { itemId: gameId(MESSAGE), amount: 1 });
        player.setQuestProgress(QUEST_ID, Stage.spokenJuliet);
    }),
    item => [MESSAGE, `Juliet gives you a message.`],
];

const deliverAMessage = (player: Player, npc: Npc): DialogueTree => [
    player => [Mood.happy, `Certainly, I'll do it straight away.`],
    juliet => [Mood.sad, `Many thanks! Oh, I'm so very grateful. You may be our only hope.`],
    ...givesMessage(player, npc),
];

/**
 * To somebody Romeo has not sent.
 *
 * UNVERIFIED (MR-94): the words of the three choices, and of what is said after each up to the message, are 2009scape's alone; no film,
 * recording or transcript has them. A film would settle it.
 */
const notStarted = (player: Player, npc: Npc): DialogueTree => [
    juliet => [
        Mood.sad,
        `Romeo, Romeo, wherefore art thou Romeo? Bold adventurer, have you seen Romeo on your travels? Skinny guy, a bit wishy washy, head full of poetry.`,
    ],
    options => [
        `Yes I've met him.`,
        [
            player => [Mood.neutral, `Yes I've met him.`],
            juliet => [Mood.neutral, `I'd be most grateful if you could please deliver a message to him?`],
            ...deliverAMessage(player, npc),
        ],
        `No, I think I'd have remembered if I'd met him.`,
        [
            player => [Mood.neutral, `No, I think I'd have remembered if I'd met him.`],
            juliet => [Mood.neutral, `Oh, well that's a shame, I was hoping that you might deliver a message to him for me.`],
            player => [Mood.neutral, `Sorry, but I don't even know what he looks like.`],
        ],
        `I guess I could look for him for you.`,
        [
            player => [Mood.neutral, `I guess I could look for him for you.`],
            juliet => [
                Mood.happy,
                `Oh, that would be so wonderful of you! I'd be most grateful if you could please deliver a message to him?`,
            ],
            ...deliverAMessage(player, npc),
        ],
    ],
];

const fromRomeo = (player: Player, npc: Npc): DialogueTree => [
    player => [Mood.neutral, `Juliet, I come from Romeo.\nHe begs me to tell you that he cares still.`],
    juliet => [Mood.neutral, `Oh how my heart soars to hear this news! Please take this message to him with great haste.`],
    player => [Mood.neutral, `Well, I hope it's good news...he was quite upset when I left him.`],
    juliet => [
        Mood.neutral,
        `He's quite often upset...the poor sensitive soul. But I don't think he's going to take this news very well, however, all is not lost.`,
    ],
    juliet => [Mood.neutral, `Everything is explained in the letter, would you be so kind and deliver it to him please?`],
    player => [Mood.neutral, `Certainly, I'll do so straight away.`],
    juliet => [Mood.neutral, `Many thanks! Oh, I'm so very grateful. You may be our only hope.`],
    ...givesMessage(player, npc),
];

const messageNews = (player: Player, npc: Npc): DialogueTree => [
    player => [Mood.neutral, `Hello Juliet!`],
    juliet => [Mood.neutral, `Hello there...have you delivered the message to Romeo yet? What news do you have from my loved one?`],
    ...(carriesOrBanks(player, MESSAGE)
        ? ([
              player => [Mood.neutral, `Oh, sorry, I've not had chance to deliver it yet!`],
              juliet => [Mood.neutral, `Oh, that's a shame. I've been waiting so patiently to hear some word from him.`],
          ] as DialogueTree)
        : ([
              player => [Mood.neutral, `Hmmm, that's the thing about messages....they're so easy to misplace...`],
              juliet => [
                  Mood.angry,
                  `How could you lose that message? It was incredibly important...and it took me an age to write! I used joined up writing and everything!`,
              ],
              juliet => [Mood.sad, `Please, take this new message to him, and please don't lose it.`],
              execute(() => giveOrDrop(player, { itemId: gameId(MESSAGE), amount: 1 })),
              item => [MESSAGE, `Juliet gives you another message.`],
          ] as DialogueTree)),
];

const messagePassed: DialogueTree = [
    player => [
        Mood.neutral,
        `Hi Juliet, I have passed your message on to Romeo...he's scared half out of his wits at the news that your father wants to kill him.`,
    ],
    juliet => [
        Mood.neutral,
        `Yes, unfortunately my father is quite the hunter, you may have seen some the animal head trophies on the wall. And it would be so awful to see Romeo's head up there with them!`,
    ],
    player => [Mood.neutral, `I know what you mean...`],
    player => [Mood.neutral, `...his hair colour will clash terribly with the rest of the decoration.`],
    juliet => [Mood.neutral, `That's not what I was suggesting at all...`],
    player => [Mood.neutral, `I know, I know...I was just kidding.`],
    player => [Mood.neutral, `Anyway, don't worry because I'm on the case. I'm going to get some help from Father Lawrence.`],
    juliet => [Mood.happy, `Oh yes, I'm sure that Father Lawrence will come up with a solution. I hope you find him soon.`],
];

const cunningPlan: DialogueTree = [
    player => [
        Mood.neutral,
        `Hi Juliet, I've found Father Lawrence and he has a cunning plan. But for it to work, I need to seek the Apothecary!`,
    ],
    juliet => [
        Mood.sad,
        `Oh good! I knew Father Lawrence would come up with something. However, I don't know where the apothecary is...I hope you find him soon. My father's temper gets no better.`,
    ],
];

const stillThePotion = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hi Juliet!`],
    juliet => [Mood.neutral, `Hi ${player.displayName}, how close am I to being with my true love Romeo?`],
    player => [Mood.neutral, `Sorry, I still have to get a special potion for you.`],
    juliet => [
        Mood.neutral,
        `Oh, I hope it isn't a love potion because you would be wasting your time. My love for Romeo grows stronger every minute...`,
    ],
    player => [Mood.neutral, `That must be because you're not with him...`],
    juliet => [Mood.neutral, `Oh no! I long to be close to my true love Romeo!`],
    player => [Mood.neutral, `Well, ok then...I'll set about getting this potion as quickly as I can!`],
    juliet => [Mood.neutral, `Fair luck to you, the end is close.`],
];

/** The south balcony, where she drinks it. */
const onTheBalcony = ({ position: { x, y } }: Npc): boolean => x >= 3155 && x <= 3161 && (y === 3425 || y === 3426);

const handsOverThePotion = (npc: Npc): DialogueTree => [
    player => [
        Mood.neutral,
        `Hi Juliet! I have an interesting proposition for you...suggested by Father Lawrence. It may be the only way you'll be able to escape from this house and be with Romeo.`,
    ],
    juliet => [Mood.neutral, `Go on....`],
    player => [Mood.happy, `I have a Cadava potion here, suggested by Father Lawrence. If you drink it, it will make you appear dead!`],
    juliet => [Mood.neutral, `Yes...`],
    player => [Mood.neutral, `And when you appear dead...your still and lifeless corpse will be removed to the crypt!`],
    juliet => [Mood.neutral, `Oooooh, a cold dark creepy crypt...`],
    juliet => [Mood.neutral, `...sounds just peachy!`],
    player => [Mood.neutral, `Then...Romeo can steal into the crypt and rescue you just as you wake up!`],
    juliet => [Mood.neutral, `...and this is the great idea for getting me out of here?`],
    player => [Mood.neutral, `To be fair, I can't take all the credit...in fact...it was all Father Lawrence's suggestion...`],
    juliet => [Mood.neutral, `Ok...if this is the best we can do...hand over the potion!`],
    // 2009scape takes the potion only at the end of the cutscene that follows
    item => [CADAVA_POTION, `You pass the suspicious potion to Juliet.`],
    juliet => [Mood.happy, `Wonderful! I just hope Romeo can remember to get me from the crypt.`],
    juliet => [
        Mood.neutral,
        `Please go to Romeo and make sure he understands. Although I love his gormless, lovelorn soppy ways, he can be a bit dense sometimes and I don't want to wake up in that crypt on my own.`,
    ],
    // Not when she stands there already: three films of 2007 (wOOq9nJ4ih4, vvkgo0mo5xA, AJU5eVg5Zls) against one of her indoors
    // (1grrZMIsT88, 3:39)
    ...(onTheBalcony(npc)
        ? []
        : ([
              juliet => [
                  Mood.neutral,
                  `Before I swig this potion down, let me stand on the balcony so that I might see the sun one last time before I am committed to the crypt.`,
              ],
          ] satisfies DialogueTree)),
];

/** The balcony cutscene, then the potion is gone and Juliet in the crypt; cut short, the player keeps the potion. */
const drinksThePotion = async (player: Player): Promise<void> => {
    if ((await playCutscene(player, JULIET_CUTSCENE)) !== 'finished') {
        return;
    }
    if (stageOf(player) === Stage.spokenApothecary && player.removeFirstItem(CADAVA_POTION) !== -1) {
        player.setQuestProgress(QUEST_ID, Stage.julietCrypt);
    }
};

/** Once the quest is done: Lost City 377's juliet_postquest, and Old School's transcript. */
const leftInTheCrypt: DialogueTree = [
    juliet => [Mood.angry, `I sat in that cold crypt for ages waiting for Romeo.`],
    juliet => [Mood.angry, `That useless fool never showed up.`],
    juliet => [Mood.angry, `And all I got was indigestion.\nI am done with men like him.`],
    juliet => [Mood.angry, `Now go away before I call my father!`],
];

export const talkToJuliet: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const talk = (tree: DialogueTree) => dialogue([player, { npc, key: 'juliet' }], tree);
    if (stage === 'complete') {
        await talk(leftInTheCrypt);
    } else if (stage === Stage.notStarted) {
        await talk(notStarted(player, npc));
    } else if (stage === Stage.spokenRomeo) {
        await talk(fromRomeo(player, npc));
    } else if (stage === Stage.spokenJuliet) {
        await talk(messageNews(player, npc));
    } else if (stage === Stage.passedMessage) {
        await talk(messagePassed);
    } else if (stage === Stage.spokenFather) {
        await talk(cunningPlan);
    } else if (stage === Stage.spokenApothecary) {
        if (!carries(player, CADAVA_POTION)) {
            await talk(stillThePotion(player));
        } else if ((await talk(handsOverThePotion(npc))) && carries(player, CADAVA_POTION)) {
            await drinksThePotion(player);
        }
    } else if (stage === Stage.julietCrypt) {
        // UNVERIFIED (MR-94): her words are 2009scape's alone. A film would settle it.
        await talk([juliet => [Mood.neutral, `Quickly! Go and tell Romeo the plan!`], player => [Mood.neutral, `I'm on my way!`]]);
    }
};
