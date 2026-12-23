import { PASS } from '@engine/action/hook/action-hook';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Mood } from '@plugins/quests/mesanim';
import { CHICKEN, goToTutorialStep, nearestNpc, whenTabOpened } from './instructions';
import { leaveIsland } from './leaving';
import { Step, inTutorial, tutorialStep } from './progress';
import { type Participants, blue } from './recap';
import { say } from './survival-tasks';

/**
 * Terrova, the Magic Instructor, and his caged chickens: his lines and boxes in turn are word for word from a video of
 * April 2007 (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's magic_instructor.rs2,
 * tut_player_magic.rs2 and tut_chicken.rs2.
 */
const AIR = 'rs:air_rune';
const MIND = 'rs:mind_rune';
const RUNES_GIVEN = 5;
const RUNES_ENOUGH = 25;
/** `guide_icon_dummy`: the question mark that marks the guides on the minimap, as an item to picture. */
const GUIDE_ICON = 'rs:unnamed_5079';
/** Lumbridge Home Teleport, on the standard spellbook. */
export const HOME_TELEPORT_BUTTON = 591;

const speakOfSpells = async (player: Player, npc: Npc): Promise<void> => {
    const finished = await dialogue(
        [player, { npc, key: 'terrova' }],
        [
            terrova => [
                Mood.neutral,
                `Good. This is a list of your spells. Currently you can only cast one offensive spell called Wind Strike. Let's try it out on one of these chickens.`,
            ],
        ],
    );
    if (finished) {
        player.giveItem({ itemId: gameId(AIR), amount: RUNES_GIVEN });
        player.giveItem({ itemId: gameId(MIND), amount: RUNES_GIVEN });
        goToTutorialStep(player, Step.castSpell);
        await dialogue([player], [items => [AIR, MIND, `Terrova gives you five ${blue('air runes')} and five ${blue('mind runes')}!`]]);
    }
};

// He speaks up of his own accord as the spells are opened
whenTabOpened(Step.openMagic, player => {
    goToTutorialStep(player, Step.magicOpened);
    const npc = nearestNpc(player, 'rs:magic_instructor');
    if (npc) {
        void speakOfSpells(player, npc);
    }
});

/** Five more of each rune the player has fewer than 25 of. */
const giveMoreRunes = async (player: Player, npc: Npc): Promise<void> => {
    // UNVERIFIED (MT-14): his runes for the asking are on no video. They and the words are Lost City's, from before the
    // tutorial was rewritten in October 2006. A video would settle it.
    const missing = [AIR, MIND].filter(rune => player.inventory.amount(rune) < RUNES_ENOUGH);
    for (const rune of missing) {
        player.giveItem({ itemId: gameId(rune), amount: Math.min(RUNES_GIVEN, RUNES_ENOUGH - player.inventory.amount(rune)) });
    }
    const box: DialogueTree =
        missing.length === 2
            ? [items => [AIR, MIND, `Terrova gives you some ${blue('air runes')} and some ${blue('mind runes')}!`]]
            : missing.length === 1
              ? [item => [missing[0], `Terrova gives you some ${blue(missing[0] === AIR ? 'air runes' : 'mind runes')}!`]]
              : [terrova => [Mood.neutral, `Sorry, I don't have any more runes just now. But I do see you have plenty.`]];
    await dialogue([player, { npc, key: 'terrova' }], box);
};

const offerTheMainland = async (player: Player, npc: Npc): Promise<void> => {
    let goes = false;
    const finished = await dialogue(
        [player, { npc, key: 'terrova' }],
        [
            terrova => [Mood.neutral, `Well, you're all finished here now. I'll give you a reasonable number of runes when you leave.`],
            options =>
                titled(`Do you want to go to the mainland?`, [
                    `Yes.`,
                    [
                        terrova => [
                            Mood.neutral,
                            `When you get to the mainland you will find yourself in the town of Lumbridge. If you want some ideas on where to go next, talk to my friend the Lumbridge Guide. You can't miss him; he's holding a big staff with a question mark on the end. He also has a white beard and carries a rucksack full of scrolls. There are also many tutors willing to teach you about the many skills you could learn.`,
                        ],
                        item => [
                            GUIDE_ICON,
                            `When you get to Lumbridge, look for this icon on your mini-map. The Lumbridge Guide or one of the other tutors should be standing near there. The Lumbridge Guide should be standing slightly to the north-east of the castle's courtyard and the others you will find scattered around Lumbridge.`,
                        ],
                        terrova => [
                            Mood.neutral,
                            `If all else fails, visit the RuneScape website for a whole chestload of information on quests, skills and minigames as well as a very good starter's guide.`,
                        ],
                        execute(() => (goes = true)),
                    ],
                    `No.`,
                    [],
                ]),
        ],
    );
    if (finished && goes) {
        await leaveIsland(player);
    }
};

export const talkToMagicInstructor: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'terrova' }];
    const step = tutorialStep(player)!;
    if (step < Step.findMagicInstructor) {
        return;
    }
    if (step === Step.findMagicInstructor) {
        const finished = await dialogue(participants, [
            player => [Mood.neutral, `Hello.`],
            terrova => [
                Mood.neutral,
                `Good day, newcomer. My name is Terrova. I'm here to tell you about Magic. Let's start by opening your spell list.`,
            ],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.openMagic);
        }
    } else if (step === Step.openMagic) {
        await dialogue(participants, [
            terrova => [Mood.neutral, `All you have to do is open the magic interface by clicking on the flashing icon.`],
        ]);
    } else if (step === Step.magicOpened) {
        await speakOfSpells(player, npc);
    } else if (step < Step.spellLanded) {
        await giveMoreRunes(player, npc);
    } else {
        await offerTheMainland(player, npc);
    }
};

export const attackChicken: npcInteractionActionHandler = async ({ player }) => {
    if (!inTutorial(player)) {
        return PASS;
    }
    await say(player, `Cast the Wind Strike spell from your spellbook to fight the chicken.`);
};

/** The first spell at a chicken always splashes, and the second never does. */
export const teachCasting: combatModifierActionHandler = action => {
    const { attacker, defender, multipliers } = action;
    if (!isPlayer(attacker) || !isNpc(defender) || defender.key !== CHICKEN) {
        return;
    }
    const step = tutorialStep(attacker);
    if (step === Step.castSpell) {
        multipliers.push(0);
        goToTutorialStep(attacker, Step.spellSplashed);
    } else if (step === Step.spellSplashed) {
        action.throughDefence = true;
        goToTutorialStep(attacker, Step.spellLanded);
    }
};

export const homeTeleport: buttonActionHandler = async ({ player }) => {
    if (!inTutorial(player)) {
        return PASS as never;
    }
    player.sendMessage(`You can't cast this spell until you have completed the Tutorial.`);
};
