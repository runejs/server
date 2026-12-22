import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';

/**
 * Brynna, the Survival Expert, by the pond on Tutorial Island. Her first two lines and her boxes of items are word for
 * word from a video uploaded 10 Oct 2006 (research/TUTORIAL-2006.md); the faces are Lost City 377's survival_guide.rs2's.
 */
// UNVERIFIED (MT-7): what she says out of turn, gives back and goes over again is on no video. It is Lost City's, whose
// other lines for her are from before the tutorial was rewritten in October 2006. A video of it would settle it.
export const AXE = 'rs:bronze_axe';
export const TINDERBOX = 'rs:tinderbox';
export const NET = 'rs:small_fishing_net';

const blue = (text: string): string => `<col=000080>${text}</col>`;
const has = (player: Player, item: string): boolean => player.inventory.has(item) || player.equipment.has(item);

const AXE_AND_TINDERBOX = items => [TINDERBOX, AXE, `The Survival Guide gives you a ${blue('tinderbox')} and a ${blue('bronze axe')}!`];
const NET_BOX = item => [NET, `The Survival Guide gives you a ${blue('net')}!`];

/** Gives back what the player has lost, and says so. */
const replaceItems = (player: Player): DialogueTree => {
    const boxes: DialogueTree = [];
    const axe = !has(player, AXE);
    const tinderbox = !has(player, TINDERBOX);
    if (axe) {
        player.giveItem(AXE);
    }
    if (tinderbox) {
        player.giveItem(TINDERBOX);
    }
    if (axe && tinderbox) {
        boxes.push(AXE_AND_TINDERBOX);
    } else if (axe) {
        boxes.push(item => [AXE, `The Survival Guide gives you a ${blue('bronze axe')}!`]);
    } else if (tinderbox) {
        boxes.push(item => [TINDERBOX, `The Survival Guide gives you a ${blue('tinderbox')}!`]);
    }
    if (tutorialStep(player)! > Step.openSkills && !has(player, NET)) {
        player.giveItem(NET);
        boxes.push(NET_BOX);
    }
    return boxes;
};

// The backpack opened: what she gave is in it
whenTabOpened(Step.viewInventory, player => {
    player.giveItem(AXE);
    player.giveItem(TINDERBOX);
    goToTutorialStep(player, Step.cutTree);
});
whenTabOpened(Step.openSkills, player => goToTutorialStep(player, Step.viewSkills));

const RECAP: Record<string, DialogueTree> = {
    'Woodcutting.': [
        player => [Mood.neutral, `Tell me about Woodcutting again.`],
        expert => [
            Mood.neutral,
            `Woodcutting, eh? Don't worry, newcomer, it's really very easy. Simply equip your axe and click on a nearby tree to chop away.`,
        ],
        expert => [
            Mood.neutral,
            `As you explore the mainland you will discover many different kinds of trees that will require different levels of Woodcutting to chop down.`,
        ],
        expert => [
            Mood.neutral,
            `Logs are not only useful for making fires. Many archers use the skill known as Fletching to craft their own bows and arrows from trees.`,
        ],
    ],
    'Firemaking.': [
        player => [Mood.neutral, `Tell me about Firemaking again.`],
        expert => [
            Mood.neutral,
            `Certainly, newcomer. When you have logs simply use your tinderbox on then. If successful, you will start a fire.`,
        ],
        expert => [
            Mood.neutral,
            `You can also set fire to logs you find lying on the floor already, and some other things can also be set alight...`,
        ],
        expert => [Mood.neutral, `A tinderbox is always a useful item to keep around!`],
    ],
    'Fishing.': [
        player => [Mood.neutral, `Tell me about Fishing again.`],
        expert => [Mood.neutral, `Ah, yes. Fishing! Fishing is undoubtedly one of the more popular hobbies here in RuneScape!`],
        expert => [Mood.neutral, `Whenever you see sparkling waters, you can be sure there's probably some good fishing to be had there!`],
        expert => [
            Mood.neutral,
            `Not only are fish absolutely delicious when cooked, there are always fighters willing to buy a well cooked fish when they're low on health.`,
        ],
        expert => [
            Mood.quiz,
            `I would recommend everybody has a go at Fishing at least once in their lives! Was there anything else you wished to hear again?`,
        ],
    ],
    'Cooking.': [
        player => [Mood.neutral, `Tell me about Cooking again.`],
        expert => [
            Mood.neutral,
            `Yes, the most basic of survival techniques. Most simple meals can be cooked on a fire by right clicking on the food, selecting use, then left clicking on the fire.`,
        ],
        expert => [
            Mood.neutral,
            `Eating food will restore a little health. The harder something is to cook, the more it will heal you. Somewhere around here is a chef who will tell you more about food and cooking it.`,
        ],
    ],
    'My stats.': [
        player => [Mood.neutral, `Tell me about my stats again.`],
        expert => [
            Mood.neutral,
            `To look at your stats, click on the bar graph icon found near your backpack icon. You can check your skill levels here.`,
        ],
        expert => [
            Mood.neutral,
            `As you move your mouse over any of the icons here, look at the bottom of the menu and you will see the exact amount of experience you have and how much is needed to get to the next level.`,
        ],
    ],
};

type Participants = Parameters<typeof dialogue>[0];

/** What the player would like to hear again, all but what they just heard, until they have had enough. */
const recap = async (participants: Participants): Promise<void> => {
    let heard: string | null = null;
    for (;;) {
        let chosen: string | null = null;
        const topics = Object.keys(RECAP).filter(topic => topic !== heard);
        const choices = topics.flatMap(topic => [topic, [...RECAP[topic], execute(() => (chosen = topic))]]);
        await dialogue(participants, [options => [...choices, ...(heard ? [`Nothing, thanks.`, []] : [])]]);
        if (!chosen) {
            return;
        }
        heard = chosen;
    }
};

export const talkToSurvivalExpert: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'expert' }];
    const step = tutorialStep(player)!;
    if (step < Step.movingAround) {
        return;
    }
    if (step === Step.movingAround) {
        const finished = await dialogue(participants, [
            expert => [
                Mood.neutral,
                `Hello there, newcomer. My name is Brynna. My job is to teach you a few survival tips and tricks. First off we're going to start with the most basic survival skill of all: making a fire.`,
            ],
            AXE_AND_TINDERBOX,
        ]);
        if (finished) {
            goToTutorialStep(player, Step.viewInventory);
        }
    } else if (step === Step.viewInventory || step === Step.openSkills) {
        await dialogue(participants, [expert => [Mood.neutral, `Hello again. You should take a look at that menu before we continue.`]]);
    } else if (step === Step.cutTree || step === Step.buildFire) {
        await dialogue(participants, [
            expert => [Mood.neutral, `Next up you need to make a fire. First, you'll need to cut down a tree to get some logs.`],
        ]);
        await dialogue(participants, replaceItems(player));
    } else if (step === Step.viewSkills) {
        const finished = await dialogue(participants, [
            expert => [
                Mood.neutral,
                `Well done! Next we need to get some food in our bellies. We'll need something to cook. There are shrimp in the pond there, so let's catch and cook some.`,
            ],
        ]);
        if (finished) {
            player.giveItem(NET);
            goToTutorialStep(player, Step.catchShrimp);
            await dialogue(participants, [NET_BOX, ...replaceItems(player)]);
        }
    } else if (step < Step.survivalDone) {
        await dialogue(participants, [
            ...replaceItems(player),
            expert => [
                Mood.neutral,
                `Hello again. Next thing is getting food in our bellies. We'll need something to cook. There are shrimp in the pond there. So let's catch and cook some.`,
            ],
        ]);
    } else {
        await dialogue(participants, [expert => [Mood.neutral, `Hello again.`], ...replaceItems(player)]);
        await recap(participants);
    }
};
