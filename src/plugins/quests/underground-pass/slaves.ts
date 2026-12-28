import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside } from '@plugins/quests/waits-there';

/** The slaves in their cages, each with a madness of his own: upass_slave.rs2. */
const SLAVES: Record<string, DialogueTree> = {
    'rs:slave': [
        player => [Mood.neutral, `Hello.`],
        slave => [
            Mood.sad,
            `Eating me... they keep eating me! Eating me from the inside! Please stop them! I can feel them wriggling around inside me right now... please stop them!`,
        ],
    ],
    'rs:slave:980': [
        player => [Mood.neutral, `Hi.`],
        slave => [
            Mood.sad,
            `Blood, blood... never enough blood to go round. When I lift up my arm like this, it all pours back into my body.`,
        ],
        slave => [
            Mood.confused,
            `I hope it remembers to go back inside my arm. And don't even ask me about my legs... how much blood are they going to need?`,
        ],
        slave => [
            Mood.neutral,
            `Blood is important. We must offer it to Zamorak every day as proof of our devotion. I just hope I don't run out!`,
        ],
    ],
    'rs:slave:981': [
        player => [Mood.confused, `Hello, are you okay?`],
        slave => [Mood.happy, `Oh yes, you're a fine one. Nice red cheeks, shiny hair.`],
        slave => [Mood.neutral, `Let's see now, some potatoes, some cabbage... Maybe half a clove of garlic...`],
        slave => [Mood.happy, `...Yes I think you'd make a fine soup. You don't mind do you?`],
        player => [Mood.angry, `Actually I do.`],
        slave => [Mood.happy, `You're welcome to have some with me of course...`],
    ],
    'rs:slave:982': [
        player => [Mood.neutral, `Hello there.`],
        slave => [Mood.sad, `Mwaarrr fnnntchh. Gbpp dng sktd delp?`],
        player => [Mood.confused, `Pardon?`],
        slave => [Mood.neutral, `Kjp lar falut: Gbpp dng sktd delp?`],
        player => [Mood.confused, `Sorry, I don't under..`],
        slave => [Mood.angry, `Mwaarrr fnnntchh. Gbpp dng sktd delp? GBPP DNG SKTD DELP!`],
    ],
    'rs:slave:983': [
        player => [Mood.neutral, `Hello...`],
        slave => [
            Mood.angry,
            `Kill the villagers, burn them all... every last one! I want nothing to survive... nothing but the sweet smell of burning flesh...`,
        ],
        player => [Mood.shock, `You're ill!`],
        slave => [Mood.neutral, `What's that? You've never smelt it before? Well, let's just say that it's an acquired taste...`],
    ],
    'rs:slave:984': [
        player => [Mood.happy, `Hello.`],
        slave => [Mood.shock, `Danger, everywhere danger! But not from man nor beast! This is the danger that is inside you.`],
        slave => [
            Mood.neutral,
            `Bring it out, nurture it, cherish it. Stroke it like you would stroke a wounded bird... then strangle it before it takes hold of your very being. Don't say I didn't warn you.`,
        ],
    ],
    'rs:slave:985': [
        player => [Mood.neutral, `Hello.`],
        slave => [
            Mood.neutral,
            `What's that... Is that a dagger I see before me? Why should I bear the slings and arrows of outrageous fortune.`,
        ],
        slave => [
            Mood.neutral,
            `For what is a man but this quintessence of dust? And so I say goodnight sweet prince. The rest is silence.`,
        ],
    ],
};
export const SLAVE_KEYS = Object.keys(SLAVES);
const TOO_LONG_HERE = 'rs:slave:980';

export const talkToSlave: npcInteractionActionHandler = async ({ player, npc }) => {
    player.sendMessage('The man seems to be in a weak state of mind.');
    if (!(await waitsBeside(player, 2))) {
        return;
    }
    const heard = await dialogue([player, { npc, key: 'slave', minds: 'any' }], SLAVES[npc.key]);
    if (heard && npc.key === TOO_LONG_HERE) {
        player.sendMessage('The prisoner has clearly been here too long.');
    }
};
