import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, titled } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Chemist of Rimmington, who has a still for lamp oil. The words are the OSRS wiki's Transcript:Chemist (rev 15095868),
 * less impling jars, which came after 2006. While Biohazard sends a player to him for touch paper he talks of that alone (quests/biohazard/samples.ts).
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'chemist' }],
        [
            options =>
                titled(`Do you want to talk about lamps?`, [
                    `Yes.`,
                    [
                        player => [face, `Hi, I need fuel for a lamp.`],
                        chemist => [face, `Hello there, the fuel you need is lamp oil, do you need help making it?`],
                        options => [
                            `Yes please.`,
                            [
                                player => [face, `Yes please.`],
                                chemist => [
                                    face,
                                    `It's really quite simple. You use the small still in here. It's all set up, so there's no fiddling around with dials...`,
                                ],
                                chemist => [face, `Just put ordinary swamp tar in, and then use a lantern or lamp to get the oil out.`],
                                player => [face, `Thanks.`],
                            ],
                            `No thanks.`,
                            [player => [face, `No thanks.`]],
                        ],
                    ],
                    `No.`,
                    [
                        player => [face, `Hello.`],
                        chemist => [face, `Oh.. hello, how's it going?`],
                        player => [face, `Good thanks.`],
                        chemist => [face, `Good to hear, sorry but I have a few things to do right now.`],
                        player => [face, `Well I'd better let you get on then.`],
                    ],
                ]),
        ],
    );
};

export default {
    pluginId: 'rs:chemist',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:chemist', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
