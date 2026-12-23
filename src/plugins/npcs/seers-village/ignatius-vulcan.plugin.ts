import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { objectIds } from '@engine/world/config/object-ids';
import { Position } from '@engine/world/position';
import { closeSkillcapeSale, isMaster } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Ignatius Vulcan (4946), Master of Firemaking, in the woods south of Seers' Village since 18 October 2006 (the RuneScape wiki, 10
 * November 2006). The sale is word for word on film, 27 June 2007 (87thgsiFVSw, 2:03), and its faces are recorded (OSRS cap3131).
 *
 * UNVERIFIED (MR-36): the rest is OSRS's Transcript:Ignatius Vulcan: his greeting (recorded), "Who are you?", what he says of his cape
 * below level 99, less its light in caves, a later perk, and his answer to a no; with it the fire he shows, which the transcript has as
 * "Ignatius makes a fire": where it burns, and for how long, is ours. A film of 2006-07 would settle them.
 */
const CREATE_FIRE = 733;
const FIRE_TICKS = 100;

/** A fire where he stands, out of nothing; it leaves no ashes (the OSRS wiki). */
const showsAFire = (player: Player, npc: Npc): void => {
    const { x, y, level } = npc.position;
    npc.playAnimation(CREATE_FIRE);
    void npc.instance.spawnTemporaryGameObject(
        { objectId: objectIds.fire, x, y, level, type: 10, orientation: 1 },
        new Position(x, y, level),
        FIRE_TICKS,
    );
    player.overhead(`Yeeouch!`);
};

const whoAreYou = (player: Player, npc: Npc): DialogueTree => [
    player => [Mood.quiz, `Who are you?`],
    ignatius => [
        Mood.neutral,
        `My name is Ignatius Vulcan. Once I was - like you - an adventurer, but that was before I realised the beauty and power of flame! Just look at this...`,
    ],
    execute(() => showsAFire(player, npc)),
    ignatius => [
        Mood.neutral,
        `Stare into the flame and witness the purity and power of fire! As my attraction to flame grew, so did my skills at firelighting. I began to neglect my combat skills, my Mining skills and my questing. Who needs such`,
    ],
    ignatius => [
        Mood.neutral,
        `mundane skills when one can harness the power of fire? After years of practice I am now the acknowledged Master of Flame! Everything must be purified by fire!`,
    ],
    player => [Mood.neutral, `Okaaaay! Err, I'll be going now. Umm, get better soon.`],
];

const THE_CAPE: DialogueTree = [
    player => [Mood.quiz, `What is that cape you're wearing?`],
    ignatius => [
        Mood.neutral,
        `This is a Skillcape of Firemaking. I was given it in recognition of my skill as the greatest firemaker in the lands! I AM the Master of Flame!`,
    ],
    player => [Mood.neutral, `Hmm, I'll be going now. Keep a sharp look out for those men with their white jackets!`],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let pays = false;
    const theSale: DialogueTree = [
        player => [Mood.quiz, `Can I buy a Skillcape of Firemaking?`],
        ignatius => [
            Mood.neutral,
            `Of course you can. You are already a master of fire, you just need the cape to prove it. That'll be 99000 coins, please.`,
        ],
        options => [
            `No thanks, that's too much.`,
            [
                player => [Mood.quiz, `No thanks, that's too much.`],
                ignatius => [Mood.neutral, `Sorry to hear that, I'll be here if you change your mind.`],
            ],
            `Okay, that seems reasonable.`,
            [player => [Mood.happy, `Okay, that seems reasonable.`], execute(() => (pays = true))],
        ],
    ];
    await dialogue(
        [player, { npc, key: 'ignatius' }],
        [
            ignatius => [Mood.quiz, `Can I help you at all?`],
            options => [
                `Who are you?`,
                whoAreYou(player, npc),
                ...(isMaster(player, 'firemaking')
                    ? [`Can I buy a Skillcape of Firemaking?`, theSale]
                    : [`What is that cape you're wearing?`, THE_CAPE]),
                `No, thanks.`,
                [player => [Mood.neutral, `No, thanks.`], ignatius => [Mood.neutral, `Okay, keep the fire burning.`]],
            ],
        ],
    );
    if (pays) {
        await closeSkillcapeSale(player, npc, {
            skill: 'firemaking',
            hood: 'rs:firemaking_hood',
            farewell: `I'm sure you'll look hot in that cape.`,
        });
    }
};

export default {
    pluginId: 'rs:ignatius_vulcan',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:ignatius_vulcan',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
} as ContentPlugin;
