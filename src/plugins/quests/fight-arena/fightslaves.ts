import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { JOE, KELVIN, Stage, npcNear, stageOf, wearsKhazardArmour } from './stages';

/**
 * The fight slaves in the cells: 377's fightslave.rs2 (Joe, Kelvin and the Fightslaves), talked to through the bars.
 * While the player looks for the Servils they are asked after them; Joe and Kelvin answer together when both are near.
 * Their other lines are picked at random: 377 rolls random(1), which is always its first line, where the transcript
 * has either of two.
 */

/** The stages at which the player asks after the Servils (377's cases). */
const ASKING: number[] = [Stage.obtainedArmour, Stage.spokenDrunkGuard, Stage.givenKhaliBrew, Stage.enteredOgreFight];

/** How near Joe and Kelvin must be to answer together (377's npc_find distance). */
const PARTNER_NEAR = 3;

const either = <T>(first: T, second: T): T => (random() < 0.5 ? first : second);

/** Joe or Kelvin: `partnerKey` is the other one, who answers too when near. */
const joeOrKelvin =
    (partnerKey: string): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        const partner = npcNear(player, partnerKey, PARTNER_NEAR);
        await dialogue([player, { npc, key: 'slave' }, { npc: partner ?? partnerKey, key: 'partner' }], slaveTree(player, partner));
    };

const slaveTree = (player: Player, partner: Npc | undefined): DialogueTree => {
    const guard = wearsKhazardArmour(player);
    if (!ASKING.includes(stageOf(player))) {
        return [
            player => [Mood.quiz, `Are you ok?`],
            guard
                ? slave => [
                      Mood.angry,
                      either(
                          `Get away, get away. One day I'll have my revenge, and I'll have all your heads.`,
                          `Spare me your fake pity. I spit on Khazard's grave, and all who do his bidding.`,
                      ),
                  ]
                : slave => [
                      Mood.neutral,
                      either(
                          `You're not safe here traveller. Leave while you still can.`,
                          `You're a brave person. If the guards get you, you'll be in here next.`,
                      ),
                  ],
        ];
    }
    if (partner) {
        return guard
            ? [
                  player => [Mood.quiz, `Do either of you know a Justin or Jeremy Servil?`],
                  slave => [Mood.angry, `If we did, why would we tell you guard?`],
                  partner => [Mood.angry, `Until our last breath, our every action will be against Khazard. Never will we help you.`],
                  slave => [Mood.angry, `I spit on Khazard's grave, and all who do his bidding.`],
              ]
            : [
                  player => [Mood.quiz, `Do either of you know a Justin or Jeremy Servil?`],
                  slave => [Mood.bored, `I have heard of those of whom you speak. But I fear it may be too late.`],
                  partner => [
                      Mood.bored,
                      `It is said that Khazard has a personal vendetta against those two, their time is therefore short.`,
                  ],
                  slave => [
                      Mood.bored,
                      `You're a brave ${player.appearance.gender === 0 ? 'man' : 'woman'}. If the guards get you, you'll be in here next.`,
                  ],
              ];
    }
    return [
        player => [Mood.quiz, `Do you know a Justin or Jeremy Servil?`],
        guard
            ? slave => [Mood.angry, `If I did, why would I tell you guard?`]
            : slave => [Mood.bored, `I have heard of those of whom you speak. But I fear it may be too late.`],
    ];
};

export const talkToJoe = joeOrKelvin(KELVIN);
export const talkToKelvin = joeOrKelvin(JOE);

const FIGHTSLAVE_LINES = [
    `Why am I here?`,
    `What did I do to deserve this?`,
    `Please help me.`,
    `You're not safe here, leave while you can.`,
];

export const talkToFightslave: npcInteractionActionHandler = async ({ player, npc }) => {
    const disguised = wearsKhazardArmour(player);
    const tree: DialogueTree = ASKING.includes(stageOf(player))
        ? [
              player => [Mood.quiz, `Do you know of a Justin or Jeremy Servil in this arena?`],
              slave => [Mood.sad, disguised ? `Please leave me alone.` : `I've not met anybody in here by that name.`],
          ]
        : [slave => [Mood.sad, disguised ? `Please leave me alone.` : FIGHTSLAVE_LINES[Math.floor(random() * FIGHTSLAVE_LINES.length)]]];
    await dialogue([player, { npc, key: 'slave' }], tree);
};
