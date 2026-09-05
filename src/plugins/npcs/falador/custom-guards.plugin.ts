import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { findNpc } from '@engine/config/config-handler';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';

const npcs = ['rs:guard:0', 'rs:guard:1'];
const npcObjects = npcs.map(sNpc => findNpc(sNpc));

export interface DialogueNpcTree {
    a?: string;
    b?: string;
    a_anim?: number;
    b_anim?: number;
}

const dialogueTrees: DialogueNpcTree[][] = [
    [
        {
            a: 'Hello sir!',
            a_anim: 863,
        },
        {
            b: 'Hello solider.',
            b_anim: 863,
        },
        {
            a: 'What is my purpose?',
        },
        {
            b: 'You get pickpocketed and murdered for scrolls with clues.',
        },
        {
            a_anim: 837,
            a: 'Oh my god.',
        },
        {
            b: 'Yeah welcome to the club pal.',
            b_anim: 2113,
        },
    ],
    [
        {
            a: 'Um... So, Sir',
        },
        {
            a_anim: 2836,
            a: 'That enhancment treatment we discussed...?',
        },
        {
            b: `Well... It's kind of weird to be saying this, given the nature of my work,`,
        },
        {
            b: `but I really think you should think twice about this enhancement therapy,`,
        },
        {
            b: `It's all still pretty experimental.`,
        },
        {
            a: `I've made up my mind about it, Sir. I gotta go big. Real big.`,
        },
        {
            b: `You're young, and I have been around the block,`,
        },
        {
            b: `so let me give a bit of advice for free: Size isn't everything.`,
        },
        {
            a: `In my world it is. All the guys are getting it done.`,
        },
        {
            b: `Really? I didn't know that. And they are not having any problems?`,
        },
        {
            b: `I mean... performing their duties so to speak.`,
        },
        {
            b_anim: 14,
            a: `On the contrary, Sir. They are real beasts, all of them.`,
        },
        {
            a: `Always at it, day and night. Really competing to see who's the biggest.`,
        },
        {
            b_anim: 404,
            b: `Wow. I mean... I don't judge, of course.`,
        },
        {
            b: `I mean, this one time in military school. I mean, I was pretty drunk, of course...`,
        },
        {
            a: `You're losing me, Sir. But can you get me those steroids or not?`,
        },
        {
            a: `I don't wanna be the smallest guy in the room.`,
        },
        {
            b_anim: 404,
            b: `Steroids? Oh, steroids! I thought you were talking about something else...`,
        },
        {
            a: `Losing me again, Sir. What did you think I was talking about?`,
        },
        {
            b: `Oh, nothing... I'll get you the damn steroids, don't worry.`,
        },
        {
            a: `I mean, I thought I was pretty clear but... `,
        },
        {
            a: `Well you seem pretty fixated on guys, though. But you know,`,
        },
        {
            a: `that's just fine. This is a medieval world we live in, and as far as I'm concerned,`,
        },
        {
            a: `who you love is entirely up to you.`,
        },
        {
            b_anim: 856,
            b: `Shut up!`,
        },
    ],
];

/**
 * Guards deep in conversation. A guard talks to one other at a time and is not drawn into another chat.
 */
const talking = new WeakSet<Npc>();

const DIALOGUE_START_TICKS = 3;
const DIALOGUE_LINE_TICKS = 5;
const IDLE_MIN_TICKS = 10;
const IDLE_MAX_TICKS = 29;
const CHAT_CHANCE = 0.14;

/**
 * A wait on the NPC's own queue, which ends with the NPC: the queue rejects when it is destroyed.
 */
const npcWait = async (npc: Npc, ticks: number): Promise<boolean> => {
    try {
        await npc.tickQueue.requestTicks({ ticks });
        return npc.exists;
    } catch {
        return false;
    }
};

/**
 * Two guards face each other and trade the lines of a tree, one every few ticks.
 */
export const chat = async (a: Npc, b: Npc, dialogueTree: DialogueNpcTree[]): Promise<void> => {
    talking.add(a);
    talking.add(b);
    a.face(b);
    b.face(a);

    try {
        if (!(await npcWait(a, DIALOGUE_START_TICKS)) || !b.exists) {
            return;
        }

        for (const line of dialogueTree) {
            a.stopAnimation();
            b.stopAnimation();
            if (line.a) {
                a.say(line.a);
            }
            if (line.b) {
                b.say(line.b);
            }
            if (line.a_anim) {
                a.playAnimation(line.a_anim);
            }
            if (line.b_anim) {
                b.playAnimation(line.b_anim);
            }

            if (!(await npcWait(a, DIALOGUE_LINE_TICKS)) || !b.exists) {
                return;
            }
        }

        a.stopAnimation();
        b.stopAnimation();
    } finally {
        talking.delete(a);
        talking.delete(b);
        a.clearFaceActor();
        b.clearFaceActor();
    }
};

/**
 * Every so often a guard looks for another guard nearby and, one time in seven, strikes up a conversation.
 */
const idle = async (npc: Npc): Promise<void> => {
    while (await npcWait(npc, randomBetween(IDLE_MIN_TICKS, IDLE_MAX_TICKS))) {
        if (random() >= CHAT_CHANCE || talking.has(npc)) {
            continue;
        }

        const closeNpcs = activeWorld.findNearbyNpcs(new Position(npc.position), 4);
        const other = closeNpcs.find(
            closeNpc => closeNpc !== npc && !talking.has(closeNpc) && npcObjects.some(oNpc => oNpc.gameId === closeNpc.id),
        );
        if (other) {
            await chat(npc, other, dialogueTrees[randomBetween(0, dialogueTrees.length - 1)]);
        }
    }
};

const guardInitAction: npcInitActionHandler = ({ npc }) => {
    idle(npc);
};

export default {
    pluginId: 'promises:custom_guards',
    hooks: [
        {
            type: 'npc_init',
            npcs: npcs,
            handler: guardInitAction,
        },
    ],
};
