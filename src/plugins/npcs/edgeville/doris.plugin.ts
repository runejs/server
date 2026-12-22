import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Doris of Edgeville, Evil Dave's mother, since 15 Mar 2006. The words are the OSRS wiki's Transcript:Doris (rev
 * 15304731). A hellcat, whose colour she cures, and Dave himself are Recipe for Disaster's, which is not built.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'doris' }],
        [
            doris => [face, `Hello again dearie. How are you doing?`],
            options => [
                `Pretty good!`,
                [player => [face, `Pretty good!`], doris => [face, `That's good to hear.`]],
                `Not too good actually`,
                [player => [face, `Not too good actually!`], doris => [face, `Oh well.`]],
                `What's it like living so close to the wilderness?`,
                [
                    player => [face, `What's it like living so close to the wilderness?`],
                    doris => [
                        face,
                        `Oh, it's not all that bad. It was a bit scary at first but as long as I don't go past the warning signs I'm all right.`,
                    ],
                    doris => [
                        face,
                        `It's actually pretty quiet here. I used to live in Lumbridge and, let me tell you, that's the dangerous place for people like me.`,
                    ],
                    doris => [
                        face,
                        `Thieves were picking people's pockets with impunity, and killing them on the streets in broad daylight!`,
                    ],
                    doris => [
                        face,
                        `And there weren't even any guards to protect us! Not that the guards in the other cities do much good to protect people from what I've heard.`,
                    ],
                    doris => [face, `I just thank goodness I haven't got an Attack option any more! I wouldn't last five minutes!`],
                ],
                `How did Dave come to be evil?`,
                [
                    player => [face, `How did Dave come to be evil?`],
                    doris => [
                        face,
                        `Oh, I don't know really. He's always been evil, I think. Maybe growing up so close to the wilderness has affected him in some way.`,
                    ],
                    doris => [
                        face,
                        `When he was little he used to want to go into Edgeville dungeon. You know how kids are, always wanting to be dungeon adventurers! But he didn't want to be a hero, he wanted to be a monster!`,
                    ],
                    doris => [
                        face,
                        `And then he spent all summer building a tree-house. Except it wasn't a tree-house, of course, it was his Tower of Fear!`,
                    ],
                    doris => [
                        face,
                        `Of course I was hoping he'd have grown out of it by now and maybe even left home. But at least it keeps him happy.`,
                    ],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:doris',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:doris', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
