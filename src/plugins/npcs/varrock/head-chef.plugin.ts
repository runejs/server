import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, ownsSkillcape, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The head chef of the Cooking Guild (847), the Skillcape of Cooking's seller from 18 Oct 2006. His talk is the OSRS
 * wiki's Transcript:Head chef (rev 15131423) less the cape's no-burn perk, which OSRS added on 3 Dec 2015: his "If you
 * ever achieve level 99 cooking..." is left out, and his price is 2009scape's (2009 game, before perks): "Most
 * certainly, just as soon as you give me 99000 gold coins." (research NS-31). Lost City 377's cooking_guild.rs2 has
 * only his greeting, whose mood it gives; the others are 2009scape's faces where it has the line (community), the
 * neutral face where it does not (marked). The guild door's words are the door's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'chef' }];
    if (!isMaster(player, 'cooking')) {
        await dialogue(participants, [
            chef => [
                Mood.happy,
                `Hello, welcome to the Cooking Guild. Only accomplished chefs and cooks are allowed in here. Feel free to use any of our facilities.`,
            ],
            options => [
                `Nice cape you're wearing!`,
                [
                    player => [Mood.happy, `Nice cape, you're wearing!`],
                    chef => [
                        Mood.happy,
                        `Thank you! It's my most prized possession, it's a Skillcape of Cooking; it shows that I've achieved level 99 Cooking and am one of the best chefs in the land!`,
                    ],
                ],
                `Thanks, bye.`,
                [player => [Mood.happy, `Thanks, bye.`]],
            ],
        ]);
        return;
    }

    // UNVERIFIED (MT-2): the sale's faces are 2009scape's, or neutral where it has none, but for two that others who sell a
    // cape are recorded with (OSRS 3129 t295 and t462). The words, the asking line too, are on a film of 27 November 2006
    // (8Xoau7Nh-lM, 0:12 to 0:31). A recording of him, or that film's picture, would settle the faces.
    let buying = false;
    let hood = false;
    const buy: DialogueTree = [
        player => [Mood.neutral, `Can I buy a Skillcape of Cooking from you?`],
        chef => [Mood.neutral, `Most certainly, just as soon as you give me 99000 gold coins.`],
        options => [
            `That's much too expensive.`,
            [player => [Mood.shock, `That's much too expensive.`], chef => [Mood.neutral, `I'm sorry you feel that way.`]],
            `Sure.`,
            [player => [Mood.happy, `Sure.`], execute(() => (buying = true))],
        ],
    ];
    await dialogue(participants, [
        chef => [
            Mood.happy,
            `Hello, welcome to the Cooking Guild. It's always great to have such an accomplished chef visit us. Say, would you be interested in a Skillcape of Cooking? They're only available to master chefs.`,
        ],
        options => [
            `No thanks.`,
            [player => [Mood.happy, `No thanks.`], chef => [Mood.happy, `Okay, come back to me if you change your mind.`]],
            `Yes please.`,
            ownsSkillcape(player, 'cooking')
                ? [
                      options => [
                          `Skillcape`,
                          buy,
                          `Hood`,
                          [
                              player => [Mood.quiz, `May I have another hood for my cape, please?`],
                              chef => [Mood.neutral, `Most certainly, and free of charge!`],
                              execute(() => (hood = true)),
                          ],
                      ],
                  ]
                : buy,
        ],
    ]);

    if (hood) {
        // UNVERIFIED (FP-3): with no room it falls at the feet, Lost City's engine rule; no source has his words for it
        giveOrDrop(player, { itemId: gameId('rs:cooking_hood'), amount: 1 });
        await dialogue(participants, [text => `The head chef hands you another hood for your skillcape.`]);
    } else if (buying) {
        if (!canAffordSkillcape(player)) {
            await dialogue(participants, [
                player => [Mood.sad, `But, unfortunately, I don't have enough money with me.`],
                chef => [Mood.neutral, `Well, come back and see me when you do.`],
            ]);
            return;
        }
        if (!hasRoomForSkillcape(player)) {
            await dialogue(participants, [
                chef => [
                    Mood.sad,
                    `Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`,
                ],
            ]);
            return;
        }
        sellSkillcape(player, 'cooking', 'rs:cooking_hood');
        await dialogue(participants, [chef => [Mood.happy, `Now you can use the title Master Chef.`]]);
    }
};

export default {
    pluginId: 'rs:head_chef',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:head_chef', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
