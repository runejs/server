import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The dwarves at the Mining Guild's entrances, Falador (382, 3294, 3295): OSRS has one talk for them all. The OSRS wiki's Transcript:Dwarf (Mining Guild) is OSRS's
 * 2018 rework of the guild (amethyst, runite, Keldagrim's blast furnace), and its first revision (2019) is after it, so
 * no revision of it is of the time, and the 435 cache has no amethyst. So Lost City 377's dwarf_mining_guild.rs2, which is
 * 377 work (its greeting's mood differs from 289's), is the source, line for line: the guild's question repeats until
 * the player is fine. "atleast" is the script's spelling. The level shown is the player's current Mining level (stat).
 */
const GUILD_LEVEL = 60;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'dwarf' }];
    await dialogue(participants, [dwarf => [Mood.quiz, `Welcome to the Mining Guild. Can I help you with anything?`]]);
    for (;;) {
        let asks = false;
        await dialogue(participants, [
            options => [
                `What have you got in the guild?`,
                [execute(() => (asks = true))],
                `No thanks, I'm fine.`,
                [player => [Mood.bored, `No thanks, I'm fine.`]],
            ],
        ]);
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
