import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Ranging Guild's doorman, and the salesman of throwing weapons within. The words are the OSRS wiki's Transcript:Ranging
 * Guild Doorman (rev 14189108) and Transcript:Tribal Weapon Salesman (rev 14310075), which Lost City 377's scripts agree with,
 * and their moods. The door is guild-doors.plugin's, and Trade the shops plugin's.
 */
const SHOP = 'rs:shop/ranging_guild_tribalshop';

const talkToDoorman: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'doorman' }],
        [
            player => [Mood.happy, `Hello there.`],
            doorman => [Mood.happy, `Greetings. If you are an experienced archer, you may want to visit the guild here...`],
        ],
    );
};

const talkToSalesman: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'salesman' }],
        [
            player => [Mood.happy, `Hello there.`],
            salesman => [Mood.happy, `Greetings, traveller. Are you interested in any throwing weapons?`],
            options => [
                `Yes I am.`,
                [player => [Mood.happy, `Yes I am.`], salesman => [Mood.happy, `That is a good thing.`], execute(() => (trades = true))],
                `Not really.`,
                [player => [Mood.neutral, `Not really.`], salesman => [Mood.neutral, `No bother to me.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:ranging_guild_doorman_and_throwing_weapons',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:ranging_guild_doorman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToDoorman,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:tribal_weapon_salesman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToSalesman,
        },
    ],
};
