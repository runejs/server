import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The guard on the roof of Port Sarim's jail (2704). The words are the OSRS wiki's Transcript:Guard (Port Sarim) (rev
 * 14898704).
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const mighty = `I am ${player.username} the Mighty!`;
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            guard => [face, `HALT! Who goes there?`],
            options => [
                `Don't worry, I'm not going to cause trouble.`,
                [
                    player => [face, `Don't worry, I'm not going to cause trouble.`],
                    guard => [face, `But you shouldn't be here - be off with you!`],
                    player => [face, `I was going anyway.`],
                ],
                mighty,
                [
                    player => [face, mighty],
                    guard => [
                        face,
                        `Mighty? You look like another of those silly adventurers who thinks they're the bee's knees just because they've done a few lousy quests!`,
                    ],
                    player => [face, `Well it sounds better than sitting on this rooftop all day looking at trees!`],
                    guard => [face, `I'll have you know it's a very important job guarding this jail!`],
                    guard => [
                        face,
                        `If anyone comes sneaking in here to mess around with the prisoners, the lads downstairs will make mincemeat of them, and I'll be here to pick them off if they try to escape.`,
                    ],
                    player => [face, `You mean people aren't meant to be able to shoot the prisoners in the cells?`],
                    guard => [face, `Yes, that's right.`],
                    player => [face, `Okay, it's been nice talking to you.`],
                ],
                `No-one, there's no-one here.`,
                [
                    player => [face, `No-one, there's no-one here.`],
                    guard => [face, `What? I can see you!`],
                    player => [face, `No, you're just imagining it. Perhaps you've been up here in the sun for too long?`],
                    guard => [face, `So who am I talking to?`],
                    player => [face, `Oh dear, you've started talking to yourself. That's a common sign that you're going mad!`],
                    guard => [face, `But... but... you're standing right there...`],
                    text => `Maybe you should leave him alone now.`,
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:jail_roof_guard',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:guard:2704', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
