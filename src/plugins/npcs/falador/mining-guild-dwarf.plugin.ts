import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The dwarves at the Mining Guild's entrances, Falador (382, 3294, 3295): OSRS has one talk for them all. The OSRS wiki's Transcript:Dwarf (Mining Guild) is OSRS's
 * 2018 rework of the guild (amethyst, runite, Keldagrim's blast furnace), and its first revision (2019) is after it, so
 * no revision of it is of the time, and the 435 cache has no amethyst. So Lost City 377's dwarf_mining_guild.rs2, which is
 * 377 work (its greeting's mood differs from 289's), is the source, line for line: the guild's question repeats until
 * the player is fine. "atleast" is the script's spelling. The level shown is the player's current Mining level (stat).
 *
 * UNVERIFIED (RT-2): the question about the ore, which the script has not: Old School's transcript and RuneScape's of the same dwarf (the choice
 * recorded too, OSRS 3131 t12711), so of August 2007 or before; the faces are ours. A film would settle it.
 *
 * He sells the Skillcape of Mining, from 18 October 2006: Jagex's manual of 8 November 2006 has him, "guarding the ladders down to the
 * Mining Guild".
 * UNVERIFIED (MR-36): the sale's words are OSRS's, recorded with their faces (cap3131), less the clause about the cape's later perk. A
 * film of 2006-07 would settle them.
 */
const GUILD_LEVEL = 60;

const sellCape = async (player: Player, npc: Npc): Promise<void> => {
    let pays = false;
    await dialogue(
        [player, { npc, key: 'dwarf' }],
        [
            player => [Mood.quiz, `I believe I can buy a Skillcape of Mining from you?`],
            dwarf => [
                Mood.neutral,
                `You believe right, miner. You have earned the right to wear one, but I'll need 99000 coins from you first.`,
            ],
            options => [
                `Sorry, that's overpriced.`,
                [
                    player => [Mood.neutral, `Sorry, that's overpriced.`],
                    dwarf => [Mood.neutral, `I'm sorry you feel that way; come back if you change your mind.`],
                ],
                `Okay then.`,
                [player => [Mood.neutral, `Okay then.`], execute(() => (pays = true))],
            ],
        ],
    );
    if (pays) {
        await closeSkillcapeSale(player, npc, { skill: 'mining', hood: 'rs:mining_hood', farewell: `Thanks very much, master miner.` });
    }
};

const ON_ORE: DialogueTree = [
    player => [Mood.quiz, `What do you dwarves do with the ore you mine?`],
    dwarf => [
        Mood.neutral,
        `What do you think? We smelt it into bars, smith the metal to make armour and weapons, then we exchange them for goods and services.`,
    ],
    player => [Mood.neutral, `I don't see many dwarves selling armour or weapons here.`],
    dwarf => [
        Mood.neutral,
        `No, this is only a mining outpost. We dwarves don't much like to settle in human cities. Most of the ore is carted off to Keldagrim, the great dwarven city. They've got a special blast furnace up there - it makes`,
    ],
    dwarf => [
        Mood.neutral,
        `smelting the ore so much easier. There are plenty of dwarven traders working in Keldagrim. Anyway, can I help you with anything else?`,
    ],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'dwarf' }];
    await dialogue(participants, [dwarf => [Mood.quiz, `Welcome to the Mining Guild. Can I help you with anything?`]]);
    for (;;) {
        let asks = false;
        let asksOfOre = false;
        let wantsCape = false;
        await dialogue(participants, [
            options => [
                `What have you got in the guild?`,
                [execute(() => (asks = true))],
                `What do you dwarves do with the ore you mine?`,
                [execute(() => (asksOfOre = true))],
                ...(isMaster(player, 'mining') ? [`Can I buy a Skillcape of Mining from you?`, [execute(() => (wantsCape = true))]] : []),
                `No thanks, I'm fine.`,
                [player => [Mood.bored, `No thanks, I'm fine.`]],
            ],
        ]);
        if (wantsCape) {
            await sellCape(player, npc);
            return;
        }
        if (asksOfOre) {
            if (!(await dialogue(participants, ON_ORE))) {
                return;
            }
            continue;
        }
        if (!asks) {
            return;
        }
        const level = player.skills.getLevel('mining');
        await dialogue(participants, [
            player => [Mood.quiz, `What have you got in the guild?`],
            dwarf => [
                Mood.happy,
                `Ooh, it's WONDERFUL! There are lots of coal rocks, and even a few mithril rocks in the guild, all exclusively for people with atleast level 60 mining.`,
            ],
            dwarf => [Mood.happy, `There's no better mining site anywhere near here.`],
            ...(level >= GUILD_LEVEL
                ? [
                      player => [Mood.happy, `It's a good thing I have level ${level} Mining.`],
                      dwarf => [Mood.happy, `Yes, that's amazing! Did you want anything else?`],
                  ]
                : [
                      player => [Mood.neutral, `So you won't let me go in there?`],
                      dwarf => [
                          Mood.neutral,
                          `Sorry, but rules are rules. Go do some more training first. Can I help you with anything else?`,
                      ],
                  ]),
        ]);
    }
};

export default {
    pluginId: 'rs:mining_guild_dwarf',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:dwarf:382', 'rs:dwarf:3294', 'rs:dwarf:3295'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
