import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Falador's carpenter, his apprentice, and the drunken man of the Rising Sun, all since 20 Feb 2006. The words are the OSRS
 * wiki's Transcript:Workman (rev 11213157), Transcript:Apprentice workman (rev 15258585) and Transcript:Drunken man (rev
 * 14328665); the workman's and the drunk's faces are 2009scape's (community). What the drunk has heard of a full drop
 * chest is the Party Room's.
 */
const WORKMAN = 'rs:workman';
/** How far the workman hears his apprentice from. */
const IN_THE_WORKSHOP = 10;

const talkToWorkman: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'workman' }],
        [
            player => [Mood.happy, `Hiya.`],
            workman => [Mood.angry, `What do you want? I've got work to do!`],
            player => [Mood.quiz, `Can you teach me anything?`],
            workman => [Mood.angry, `No - I've got one lousy apprentice already, and that's quite enough hassle! Go away!`],
        ],
    );
};

/** UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them. */
const talkToApprentice: npcInteractionActionHandler = async ({ player, npc }) => {
    const face = Mood.neutral;
    const workman = activeWorld.findNearbyNpcs(npc.position, IN_THE_WORKSHOP, npc.instance.instanceId).find(({ key }) => key === WORKMAN);
    await dialogue(
        [player, { npc, key: 'apprentice' }, { npc: workman ?? WORKMAN, key: 'workman' }],
        [
            player => [face, `Hiya.`],
            apprentice => [
                face,
                `Sorry, I haven't got time to chat. We've only just finished a collossal order of furniture for the Varrock area, and already there's more work coming in.`,
            ],
            player => [face, `Varrock?`],
            apprentice => [face, `Yeah, the Council's had it redecorated.`],
            workman => [face, `- Oi - stop gabbing and get that chair finished!`],
            apprentice => [face, `You'd better let me get on with my work.`],
            player => [face, `Ok, bye.`],
        ],
    );
};

const talkToDrunk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'drunk' }],
        [
            player => [Mood.happy, `Hello.`],
            drunk => [Mood.drunk, `... whassup?`],
            player => [Mood.quiz, `Are you alright?`],
            drunk => [Mood.drunk, `... see... two of you... why there two of you?`],
            player => [Mood.happy, `There's only one of me, friend.`],
            drunk => [Mood.drunk, `... no, two of you... you can't count...\n... maybe you drunk too much...`],
            player => [Mood.happy, `Whatever you say, friend.`],
            drunk => [Mood.drunk, `... giant hairy cabbages...`],
        ],
    );
};

export default {
    pluginId: 'rs:falador_workmen_and_drunk',
    hooks: [
        { type: 'npc_interaction', npcs: WORKMAN, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToWorkman },
        {
            type: 'npc_interaction',
            npcs: 'rs:apprentice_workman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToApprentice,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:drunken_man',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToDrunk,
        },
    ],
};
