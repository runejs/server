import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Master fisher at the door of the Fishing Guild (308): his two greetings are Lost City 377's fishing_guild.rs2's, by the Fishing
 * level the player has now, and from 18 October 2006 he sells the Skillcape of Fishing. The sale is word for word on film, 4
 * February 2007 (X1KjOMAmJ_g, 3:29), and the faces are recorded (OSRS cap3131).
 *
 * UNVERIFIED (MR-36): what he says of his cape to somebody below 99, and "Okay, suit yourself.", are OSRS's, the first less its clause
 * about the cape's later perk. A film of 2006-07 would settle them.
 */
const GUILD_LEVEL = 68;
const ABOUT_THE_CAPE = `Can you tell me about that skillcape you're wearing?`;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'fisher' }];
    if (player.skills.getLevel('fishing') < GUILD_LEVEL) {
        await dialogue(participants, [
            fisher => [Mood.happy, `Hello, I'm afraid only the top fishers are allowed to use our premier fishing facilities.`],
        ]);
        return;
    }
    let pays = false;
    await dialogue(participants, [
        fisher => [Mood.happy, `Hello, welcome to the fishing guild. Please feel free to make use of any of our facilities.`],
        options =>
            titled(`Would you like to ask about his Skillcape of Fishing?`, [
                `Yes.`,
                isMaster(player, 'fishing')
                    ? [
                          player => [Mood.quiz, ABOUT_THE_CAPE],
                          fisher => [
                              Mood.happy,
                              `I'm happy to say that being such a fine fisher yourself, I'm happy to offer you the opportunity to purchase a fine skillcape just like this one. Are you interested? It would cost 99000 coins.`,
                          ],
                          options => [
                              `Yes.`,
                              [player => [Mood.neutral, `Yes, please.`], execute(() => (pays = true))],
                              `No.`,
                              [player => [Mood.neutral, `No, thanks.`], fisher => [Mood.neutral, `Okay, suit yourself.`]],
                          ],
                      ]
                    : [
                          player => [Mood.quiz, ABOUT_THE_CAPE],
                          fisher => [
                              Mood.happy,
                              `I'm happy to, my friend. This beautiful cape was presented to me in recognition of my skills and experience as a fisherman and I was asked to be the head of this guild at the same time.`,
                          ],
                          fisher => [
                              Mood.happy,
                              `As the best fisherman in the guild it is my duty to control who has access to the guild and to say who can buy similar skillcapes.`,
                          ],
                      ],
                `No.`,
                [],
            ]),
    ]);
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'fishing',
            hood: 'rs:fishing_hood',
            farewell: `Excellent! Wear that cape with pride my friend.`,
        });
    }
};

export default {
    pluginId: 'rs:master_fisher',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:master_fisher',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} as ContentPlugin;
