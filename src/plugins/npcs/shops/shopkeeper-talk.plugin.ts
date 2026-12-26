import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { HAS_NOT_SEEN_HIM, asksForAvan } from '@plugins/quests/family-crest/asked-of-avan';
import { Mood } from '@plugins/quests/mesanim';
import { hasBrokenPickaxe } from './mending.plugin';
import { openShopOf } from './shops.plugin';

/**
 * What shopkeepers with no plugin of their own say when spoken to, each opening their shop at the end of it. The words are
 * the OSRS wiki's transcripts (the revision by each), standard dialogue; the moods are Lost City 377's, whose scripts have
 * the same lines, older. Trade is the shops plugin's, and their treasure trail lines are not built.
 */
interface Shopkeeper {
    npc: string;
    /** What is said, the `shop` step opening the shop once the talk is over. The NPC speaks as `keeper`. */
    talk: (shop: DialogueTree, player: Player) => DialogueTree;
}

const MONKEY_MADNESS = 'rs:monkey_madness';

const tonysPizza = (shop: DialogueTree): DialogueTree => [
    player => [Mood.quiz, `Can I have some pizza too?`],
    keeper => [Mood.neutral, `Well this pizza is really meant to be for the bandits. I guess I could sell you some pizza bases though`],
    options => [
        `Yes, Okay.`,
        [player => [Mood.neutral, `Yes, Okay.`], ...shop],
        `Oh if I have to pay I don't want any.`,
        [player => [Mood.neutral, `Oh if I have to pay I don't want any.`]],
    ],
];
const LEAVE_TONY: DialogueTree = [player => [Mood.neutral, `Okay, I'll leave you to it.`]];

const SHOPKEEPERS: Shopkeeper[] = [
    {
        // Transcript:Wayne (rev 15127853)
        npc: 'rs:wayne',
        talk: shop => [
            keeper => [Mood.happy, `Welcome to Wayne's Chains. Do you wanna buy or sell some chain mail?`],
            options => [`Yes please.`, shop, `No thanks.`, [player => [Mood.neutral, `No thanks.`]]],
        ],
    },
    {
        // Transcript:Zeke (rev 15127534), without what he says of Ali Morrisane after Rogue Trader, which is not built. That
        // his first answer opens the shop is Lost City's.
        npc: 'rs:zeke',
        talk: (shop, player) => [
            keeper => [Mood.happy, `A thousand greetings, sir.`],
            options => [
                `Do you want to trade?`,
                [
                    player => [Mood.neutral, `Do you want to trade?`],
                    keeper => [Mood.happy, `Yes, certainly. I deal in scimitars.`],
                    ...shop,
                ],
                `Nice cloak.`,
                [player => [Mood.neutral, `Nice cloak.`], keeper => [Mood.neutral, `Thank you.`]],
                `Could you sell me a dragon scimitar?`,
                // UNVERIFIED (MT-15): the moods; Lost City's script is older than dragon scimitars. A recording would settle them
                [
                    player => [Mood.neutral, `Could you sell me a dragon scimitar?`],
                    keeper => [Mood.neutral, `A dragon scimitar? A DRAGON scimitar?`],
                    keeper => [Mood.neutral, `The banana-brained nitwits who make them would never dream of selling any to me.`],
                    ...(player.quests.some(quest => quest.questId === MONKEY_MADNESS && quest.complete)
                        ? [player => [Mood.neutral, `Hmmm, funny you should say that...`]]
                        : [
                              keeper => [Mood.neutral, `Seriously, you'll be a monkey's uncle before you'll ever hold a dragon scimitar.`],
                              player => [Mood.neutral, `Oh well, thanks anyway.`],
                          ]),
                    keeper => [Mood.neutral, `Perhaps you'd like to take a look at my stock?`],
                    options => [`Yes please, Zeke.`, shop, `Not today, thank you.`, []],
                ],
                ...asksForAvan(player, [keeper => [Mood.neutral, HAS_NOT_SEEN_HIM]]),
            ],
        ],
    },
    {
        // Transcript:Valaine (rev 14310112)
        npc: 'rs:valaine',
        talk: shop => [
            keeper => [Mood.neutral, `Hello there. Want to have a look at what we're selling today?`],
            options => [`Yes please.`, shop, `No thank you.`, [player => [Mood.neutral, `No thank you.`]]],
        ],
    },
    {
        // Transcript:Scavvo (rev 14305898)
        npc: 'rs:scavvo',
        talk: shop => [
            keeper => [Mood.happy, `'Ello matey! D'ya wanna buy some exciting new toys?`],
            options => [
                `No, toys are for kids.`,
                [player => [Mood.confused, `No, toys are for kids.`]],
                `Let's have a look then.`,
                shop,
                `Ooh, goody goody, toys!`,
                [player => [Mood.happy, `Ooh goody goody, toys!`], ...shop],
                // UNVERIFIED (MT-15): the question and its moods; Lost City's older script has no such option. A screenshot of
                // 2006 or a dated update would settle it
                `Why do you sell most rune armour but not platebodies?`,
                [
                    player => [Mood.neutral, `Why do you sell most rune armour but not platebodies?`],
                    keeper => [
                        Mood.neutral,
                        `Oh, you have to complete a special quest in order to wear rune platemail. You should talk to the Guildmaster downstairs about that.`,
                    ],
                ],
            ],
        ],
    },
    {
        // Transcript:Drogo dwarf (rev 14785767)
        npc: 'rs:drogo_dwarf',
        talk: shop => [
            keeper => [Mood.happy, `'Ello, welcome to my Mining shop, friend!`],
            options => [
                `Do you want to trade?`,
                [player => [Mood.neutral, `Do you want to trade?`], ...shop],
                `Hello, shorty.`,
                [player => [Mood.happy, `Hello, shorty.`], keeper => [Mood.angry, `I may be short, but at least I've got manners.`]],
                `Why don't you ever restock ores and bars?`,
                [
                    player => [Mood.quiz, `Why don't you ever restock ores and bars?`],
                    keeper => [Mood.happy, `The only ores and bars I sell are those sold to me.`],
                ],
            ],
        ],
    },
    {
        // Transcript:Nurmof (rev 14846446). What he says of mending is Lost City's (mending.plugin.ts)
        npc: 'rs:nurmof',
        talk: (shop, player) => [
            keeper => [Mood.happy, `Greetings and welcome to my pickaxe shop. Do you want to buy my premium quality pickaxes?`],
            options => [
                `Yes, please.`,
                shop,
                `No, thank you.`,
                [player => [Mood.neutral, `No, thank you.`]],
                `Are your pickaxes better than other pickaxes, then?`,
                [
                    player => [Mood.neutral, `Are your pickaxes better than other pickaxes, then?`],
                    keeper => [
                        Mood.happy,
                        `Of course they are! My pickaxes are made of higher grade metal than your ordinary bronze pickaxes, allowing you to mine that ore just a little bit faster than normal.`,
                    ],
                ],
                ...(hasBrokenPickaxe(player)
                    ? [
                          `Can you repair my pickaxe for me?`,
                          [
                              player => [Mood.sad, `Can you repair my pickaxe for me?`],
                              keeper => [
                                  Mood.shock,
                                  `Of course I can, though the materials may cost you. Just hand me the pickaxe and I'll have a look.`,
                              ],
                          ],
                      ]
                    : []),
            ],
        ],
    },
    {
        // Transcript:Fat Tony (rev 14291795). The menu after his story is Lost City's
        npc: 'rs:fat_tony',
        talk: shop => [
            keeper => [Mood.angry, `Go away I'm very busy!`],
            options => [
                `Sorry to disturb you.`,
                [player => [Mood.neutral, `Sorry to disturb you.`]],
                `What are you busy doing?`,
                [
                    player => [Mood.quiz, `What are you busy doing?`],
                    keeper => [Mood.neutral, `I'm cooking pizzas for the people in this camp.`],
                    keeper => [Mood.sad, `Not that these louts appreciate my gourmet cooking!`],
                    options => [
                        `So what is a gourmet chef doing cooking for bandits?`,
                        [
                            player => [Mood.quiz, `So what is a gourmet chef doing cooking for bandits?`],
                            keeper => [
                                Mood.sad,
                                `Well I'm an outlaw. I was accused of giving the king food poisoning! The thought of it! I think he just drank too much wine that night.`,
                            ],
                            keeper => [
                                Mood.sad,
                                `I had to flee the kingdom of Misthalin! The bandits give me refuge here as long as I cook for them.`,
                            ],
                            options => [`Can I have some pizza too?`, tonysPizza(shop), `Okay, I'll leave you to it.`, LEAVE_TONY],
                        ],
                        `Can I have some pizza too?`,
                        tonysPizza(shop),
                        `Okay, I'll leave you to it.`,
                        LEAVE_TONY,
                    ],
                ],
                `Have you anything to sell?`,
                [
                    player => [Mood.quiz, `Have you anything to sell?`],
                    keeper => [Mood.neutral, `Well I guess I can sell you some half made pizzas.`],
                    ...shop,
                ],
            ],
        ],
    },
    {
        // Transcript:Noterazzo (rev 15174100)
        npc: 'rs:noterazzo',
        talk: shop => [
            keeper => [Mood.shifty, `Hey wanna trade? I'll give the best deals you can find.`],
            options => [
                `Yes please.`,
                shop,
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`]],
                `How can you afford to give such good deals?`,
                [
                    player => [Mood.quiz, `How can you afford to give such good deals?`],
                    keeper => [
                        Mood.shifty,
                        `The general stores in Asgarnia and Misthalin are heavily taxed. It really makes it hard for them to run an effective business. For some reason taxmen don't visit my store.`,
                    ],
                ],
            ],
        ],
    },
];

const hookFor = ({ npc: key, talk }: Shopkeeper): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs: key,
    options: 'talk-to',
    priority: -20,
    mayPass: true,
    walkTo: true,
    handler: async ({ player, npc }) => {
        let opens = false;
        await dialogue([player, { npc, key: 'keeper' }], talk([execute(() => (opens = true))], player));
        if (opens) {
            openShopOf(player, npc);
        }
    },
});

export default {
    pluginId: 'rs:shopkeeper_talk',
    hooks: SHOPKEEPERS.map(hookFor),
} as ContentPlugin;
