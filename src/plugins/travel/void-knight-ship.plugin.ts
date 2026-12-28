import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { voidKnightsSquireTalk } from '../npcs/void-knights/talk';
import { type Gangplank, Route, type Voyage, gangplankHooks, setSail } from './ship';

/**
 * The ship between Port Sarim and the Void Knights' Outpost, since 18 April 2006: "Find the boat ... just south of the Lady Lumbridge and
 * speak with the Squire" (Jagex's guide to Pest Control, 5 December 2006). The words are the OSRS wiki's Transcript:Squire (Void Knights).
 *
 * The Squire's greeting at Port Sarim, the four choices, "I'd like to go to your outpost.", "Certainly, right this way." and the gangplank's line are on a
 * film of 11 March 2007 (Pyv0qOKNYQQ, 3:02 to 3:09), which is cut and tells nothing of the time.
 *
 * UNVERIFIED (PC-1): his other words, that the voyage takes as long as the Karamja boats', and that it ends on deck beside the gangplank, as
 * theirs do. An uncut film of the trip would settle them.
 */
const PORT_SARIM_SQUIRE = 'rs:squire:3801';
const OUTPOST_SQUIRE = 'rs:squire:3800';

const TO_OUTPOST: Voyage = {
    place: 'the Void Knight outpost',
    route: Route.PORT_SARIM_TO_VOID_KNIGHTS,
    destination: new Position(2662, 2676, 1),
};
const TO_PORT_SARIM: Voyage = { place: 'Port Sarim', route: Route.VOID_KNIGHTS_TO_PORT_SARIM, destination: new Position(3041, 3199, 1) };

const face = Mood.neutral;

const atPortSarim: npcInteractionActionHandler = async ({ player, npc }) => {
    let sails = false;
    const go: DialogueTree = [
        player => [face, `I'd like to go to your outpost.`],
        knight => [face, `Certainly, right this way.`],
        execute(() => {
            sails = true;
        }),
    ];
    const talk = voidKnightsSquireTalk({
        [`Where does this ship go?`]: [
            player => [face, `Where does this ship go?`],
            knight => [face, `To the Void Knight outpost. It's a small island just off Karamja.`],
            options => [`I'd like to go to your outpost.`, go, `That's nice.`, [player => [face, `That's nice.`]]],
        ],
        [`I'd like to go to your outpost.`]: go,
    });
    if ((await dialogue([player, { npc, key: 'knight' }], talk)) && sails) {
        await setSail(player, TO_OUTPOST, null);
    }
};

const atOutpost: npcInteractionActionHandler = async ({ player, npc }) => {
    let sails = false;
    const talk: DialogueTree = [
        knight => [face, `Hi, how can I help you?`],
        options => [
            `I'd like to go back to Port Sarim please.`,
            [
                player => [face, `I'd like to go back to Port Sarim please.`],
                knight => [face, `Ok, but please come back soon and help us.`],
                execute(() => {
                    sails = true;
                }),
            ],
            `I'm fine thanks.`,
            [player => [face, `I'm fine thanks.`]],
        ],
    ];
    if ((await dialogue([player, { npc, key: 'knight' }], talk)) && sails) {
        await setSail(player, TO_PORT_SARIM, null);
    }
};

const GANGPLANKS: Gangplank[] = [
    { object: 'rs:object/14304', boarding: true, turned: true },
    { object: 'rs:object/14305', boarding: false, turned: true },
    { object: 'rs:object/14306', boarding: true, turned: true },
    { object: 'rs:object/14307', boarding: false, turned: true },
];

const plugin: ContentPlugin = {
    pluginId: 'rs:void_knight_ship',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: PORT_SARIM_SQUIRE,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: atPortSarim,
        },
        {
            type: 'npc_interaction',
            npcs: OUTPOST_SQUIRE,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: atOutpost,
        },
        ...gangplankHooks(GANGPLANKS),
    ],
};

export default plugin;
