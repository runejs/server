import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Guild master of the Champions' Guild. With no other question to ask, the player goes straight to what the place is,
 * as in Lost City 377's guild_master.rs2, whose moods these are; the words are the OSRS wiki's Transcript:Guildmaster (rev
 * 15279257) too. A player who may start Dragon Slayer has a menu of him (quests/dragon-slayer/guildmaster.ts); he knows of
 * champions' scrolls too, which are not built.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'master' }],
        [
            master => [Mood.neutral, `Greetings!`],
            player => [Mood.quiz, `What is this place?`],
            master => [
                Mood.neutral,
                `This is the Champions' Guild. Only adventurers who have proved themselves worthy by gaining influence from quests are allowed in here.`,
            ],
        ],
    );
};

export default {
    pluginId: 'rs:champions_guild_master',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:guild_master', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
