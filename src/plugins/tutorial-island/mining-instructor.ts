import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep } from './instructions';
import { Step, tutorialStep } from './progress';
import { type Participants, blue, hearAgain } from './recap';

/**
 * Dezzick, the Mining Instructor, in the caves: his lines and boxes on the way to the dagger are word for word from a video
 * of April 2007 (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's mining_instructor.rs2.
 */
// UNVERIFIED (MT-10): what he goes over again and says out of turn is on no video. It is Lost City's, from before the
// tutorial was rewritten in October 2006. A video of it would settle it.
export const PICKAXE = 'rs:bronze_pickaxe';
export const HAMMER = 'rs:hammer';

/** Gives the player the tools they have been taught to use and do not have, and says so. */
const replaceTools = (player: Player): DialogueTree => {
    const step = tutorialStep(player)!;
    const boxes: DialogueTree = [];
    if (step >= Step.mineRocks && !player.inventory.has(PICKAXE) && !player.equipment.has(PICKAXE)) {
        player.giveItem(PICKAXE);
        boxes.push(item => [PICKAXE, `Dezzick gives you a ${blue('bronze pickaxe!')}`]);
    }
    if (step >= Step.smithDagger && !player.inventory.has(HAMMER)) {
        player.giveItem(HAMMER);
        boxes.push(item => [HAMMER, `Dezzick gives you a ${blue('hammer!')}`]);
    }
    return boxes;
};

const topics = (name: string): Record<string, DialogueTree> => ({
    'Tell me about prospecting again.': [
        player => [Mood.neutral, `Tell me about prospecting again.`],
        miner => [
            Mood.neutral,
            `It's really very simple. Usually when you go mining you can see if there is ore in a rock or not by its color.`,
        ],
        miner => [
            Mood.neutral,
            `If you come across a rock you've not seen before and want to know what it is, or if you can't tell if a rock contains ore just by sight,`,
        ],
        miner => [
            Mood.neutral,
            `then simply right click on the rock and select 'prospect' to check closely. Anything else you wanted to know?`,
        ],
    ],
    'Tell me about Mining again.': [
        player => [Mood.neutral, `Tell me about mining again.`],
        miner => [Mood.neutral, `Certainly, ${name}. To mine you need a pickaxe. Different pickaxes let you mine more efficiently.`],
        miner => [
            Mood.neutral,
            `You have a bronze pickaxe there, which is the most inefficient pickaxe available, but is perfect for a beginner.`,
        ],
        miner => [
            Mood.neutral,
            `To mine, simply click on a rock that contains ore while you have a pickaxe with you, and you will keep mining the rock until you manage to get some ore, or until it is empty.`,
        ],
        miner => [Mood.neutral, `The better the pickaxe you use, the faster you will get ore from the rock you're mining.`],
        miner => [
            Mood.neutral,
            `You will be able to buy better pickaxes from the Dwarven Mine when you reach the mainland, but they can be expensive.`,
        ],
        miner => [
            Mood.neutral,
            `Also, the better the pickaxe the higher the Mining level required to use it will be. Was there anything else you wanted to hear?`,
        ],
    ],
    'Tell me about smelting again.': [
        player => [Mood.neutral, `Tell me about smelting again.`],
        miner => [
            Mood.neutral,
            `Smelting is very easy. Simply take the ores required to make a metal to a furnace, then use the ores on the furnace to smelt them into a bar of metal.`,
        ],
        miner => [
            Mood.neutral,
            `Furnaces are expensive to build and maintain, so there are not that many scattered around the world. I suggest when you find one you remember its location for future use.`,
        ],
        miner => [Mood.neutral, `An alternative to using a furnace to smelt your ore is to use high-level magic to do it.`],
        miner => [Mood.neutral, `As well as letting you smelt ore anywhere, it has a guaranteed success rate in smelting all ores.`],
        miner => [
            Mood.neutral,
            `Some metals, such as iron, contain impurities and can be destroyed during the smelting process in a traditional furnace, but magical heat does not destroy them.`,
        ],
        miner => [Mood.quiz, `Anything else?`],
    ],
    'Tell me about Smithing again.': [
        player => [Mood.neutral, `Tell me about Smithing again.`],
        miner => [Mood.neutral, `Take the hammer I have given you, or buy a new one from a general store, and proceed to a nearby anvil.`],
        // "be be" is the game's own slip (Lost City cites a video, 7zsi7hiF4SQ)
        miner => [
            Mood.neutral,
            `When you use a metal bar on an anvil you will be be able to choose the item you want to smith, as long as you have a high enough Smithing level and the correct number of bars.`,
        ],
        miner => [Mood.neutral, `It's a pretty straightfoward skill as I'm sure you discovered while making me that lovely bronze dagger.`],
        miner => [
            Mood.neutral,
            `The higher Smithing level you reach, the better quality of metal you can work with. You start off on bronze and work your way up as your Smithing skills increase.`,
        ],
        miner => [Mood.quiz, `Anything else, ${name}?`],
    ],
});

export const talkToMiningInstructor: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'miner' }];
    const step = tutorialStep(player)!;
    const name = player.username;
    if (step < Step.findMiningInstructor) {
        return;
    }
    if (step === Step.findMiningInstructor) {
        const finished = await dialogue(participants, [
            miner => [
                Mood.quiz,
                `Hi there. You must be new around here. So what do I call you? 'Newcomer' seems so impersonal, and if we're going to be working together, I'd rather call you by name.`,
            ],
            player => [Mood.neutral, `You can call me ${name}.`],
            miner => [Mood.neutral, `Ok then, ${name}. My name is Dezzick and I'm a miner by trade. Let's prospect some of those rocks.`],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.prospect);
        }
    } else if (step === Step.prospectedTinLast || step === Step.prospectedCopperLast) {
        const finished = await dialogue(participants, [
            player => [Mood.neutral, `I prospected both types of rock! One set contains tin and the other has copper ore inside.`],
            miner => [Mood.neutral, `Absolutely right, ${name}. These two ore types can be smelted together to make bronze.`],
            miner => [
                Mood.neutral,
                `So now you know what ore is in the rocks over there, why don't you have a go at mining some tin and copper? Here, you'll need this to start with.`,
            ],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.mineRocks);
            await dialogue(participants, replaceTools(player));
        }
    } else if (step === Step.mineRocks || step === Step.minedCopper || step === Step.minedTin) {
        await dialogue(participants, [
            miner => [Mood.neutral, `The rocks around here contain tin and copper. You should try mining some.`],
        ]);
        await dialogue(participants, replaceTools(player));
    } else if (step === Step.smelt) {
        await dialogue(participants, [
            miner => [
                Mood.neutral,
                `Now that you have some ore, you should smelt it into a bronze bar. You can use the furnace over there to do so.`,
            ],
        ]);
        await dialogue(participants, replaceTools(player));
    } else if (step === Step.barMade) {
        const finished = await dialogue(participants, [
            player => [Mood.quiz, `How do I make a weapon out of this?`],
            miner => [Mood.neutral, `Okay, I'll show you how to make a dagger out of it. You'll be needing this...`],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.smithDagger);
            await dialogue(participants, replaceTools(player));
        }
    } else if (step === Step.smithDagger) {
        await dialogue(participants, [miner => [Mood.neutral, `See if you can use the anvil here to make a bronze dagger.`]]);
        await dialogue(participants, replaceTools(player));
    } else {
        await dialogue(participants, replaceTools(player));
        const all = topics(name);
        const prospecting = 'Tell me about prospecting again.';
        let asked: Record<string, DialogueTree> = step < Step.mineRocks ? { [prospecting]: all[prospecting] } : all;
        while (
            await hearAgain(participants, asked, [
                `Nope, I'm ready to move on!`,
                [player => [Mood.neutral, `Nope, I'm ready to move on!`], miner => [Mood.neutral, `Ok then, ${name}.`]],
            ])
        ) {
            asked = all;
        }
    }
};
