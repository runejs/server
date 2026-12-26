import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { setLostSword } from '@plugins/quests/demon-slayer/stages';
import { type Chosen, DARKLIGHT, QUEST_ID, Stage, isDone, stageOf, stateOf, update } from './stages';

/**
 * The end: Silverlight has become Darklight, and its power goes into one skill (572 t1419 to 1434, 3333 t2490 to 2499). The skills are
 * those of Jagex's page of the quest, kept 2 November 2006: five of them, and not Magic, which Old School and tip.it (22 September 2006)
 * have too (settled, coordinator, 25 December 2026).
 */
export const REWARD_XP = 10_000;

const SKILLS = {
    strength: 'Strength',
    attack: 'Attack',
    defence: 'Defence',
    hitpoints: 'Hitpoints',
    ranged: 'Ranged',
} as const satisfies Record<Chosen, string>;

const PAGES: Chosen[][] = [
    ['strength', 'attack', 'defence'],
    ['hitpoints', 'ranged'],
];

export const chosenIn = (player: Player): Chosen => stateOf(player).skill ?? 'strength';
/** As on salmoneus.net's screenshot, kept 11 March 2007; the recordings have today's words, the experience before the sword. */
export const rewardLines = (player: Player): string[] => ['Darklight sword', `10,000 ${SKILLS[chosenIn(player)]} XP`];

const page = (nth: number, picks: (skill: Chosen) => void): DialogueTree => [
    options =>
        titled('Select a skill to advance', [
            ...PAGES[nth].flatMap(skill => [`* ${SKILLS[skill]} *`, [execute(() => picks(skill))]]),
            nth === 0 ? '--- More ---' : '--- Previous ---',
            [leadTo(() => page(1 - nth, picks))],
        ]),
];

const seesTheSword: DialogueTree = [
    item => [DARKLIGHT, `As you strike the final blow, Silverlight is drenched with Agrith-Naar's foul-smelling ichor!`],
    item => [
        DARKLIGHT,
        `You try to wipe Silverlight clean, but Agrith-Naar's blood has fused with the blade. You heft the sword and sense that it has become more powerful.`,
    ],
];

/**
 * Asked as he falls.
 *
 * UNVERIFIED (CQ-110 i): and again of whoever has walked off from the choice, by anybody in the room or by coming back to it; no recording
 * walks off.
 */
export const choosesSkill = async (player: Player, isAskedAgain = false): Promise<void> => {
    let picked: Chosen | null = null;
    const isHeardOut = await dialogue(
        [player],
        [
            ...(isAskedAgain ? [] : seesTheSword),
            text => `You feel the power flowing up into your arm. You can direct it into any combat skill...`,
            ...page(0, skill => (picked = skill)),
        ],
    );
    if (!isHeardOut || !picked || stageOf(player) !== Stage.demonDead) {
        return;
    }
    update(player, { skill: picked });
    player.setQuestProgress(QUEST_ID, 'complete');
};

/**
 * "You can also buy the Darklight sword from Sir Prysin for 1k after the quest" (tip.it, 22 September 2006).
 *
 * UNVERIFIED (CQ-110 m): his words, which are those for a lost Silverlight with the other name; no source has them.
 */
setLostSword(player => (isDone(player) ? { itemKey: DARKLIGHT, name: 'Darklight', price: 1000 } : null));
