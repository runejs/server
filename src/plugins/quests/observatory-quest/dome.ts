import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';
import { waitsThere } from '@plugins/quests/waits-there';
import { QUEST_ID, Stage, isDone, stageOf, stateOf, update } from './stages';

/** The dome up on the cliff, its professor and its telescope: observatory_professor.rs2 and quest_itgronigen.rs2. */
export const DOME_PROFESSOR = 'rs:observatory_professor:490';
export const TELESCOPE = 2210;

/** "Telescope View", and the sign in the middle of it, by the cache. */
export const VIEW = { widgetId: 327, sign: 94 } as const;
/** p_delay(2). UNVERIFIED (MF-198): with no movement, though the cache has human_use_telescope (3649), as no source has him make one here. */
const LOOKS_FOR = 2;
const HEARS_WITHIN = 7;

type Gift = { skill: SkillName } | { item: string; amount: number };
interface Sign {
    name: string;
    model: number;
    says: string;
    gift: Gift;
}
const sign = (name: string, model: number, says: string, gift: Gift): Sign => ({ name, model, says, gift });
/**
 * The twelve and what each is worth (Jagex's manual, article 1819). His "Amulet of protection" is Classic's name for the amulet of defence; how many
 * doses the potion has he does not say (UNVERIFIED, MF-198: one, as in Lost City and Old School). Model 3056 is the frame around them.
 */
export const SIGNS: Sign[] = [
    sign('capricorn', 3049, `Capricorn the goat.\nYou are granted an increase in strength.`, { skill: 'strength' }),
    sign('virgo', 3050, `Virgo the virtuous.\nThe strong and peaceful nature of Virgo boosts your defence.`, { skill: 'defence' }),
    sign('libra', 3051, `Libra the scales.\nThe scales of justice award you with law runes.`, { item: 'rs:law_rune', amount: 3 }),
    sign('aquarius', 3052, `Aquarius the water-bearer.\nThe Gods of water award you with water runes.`, {
        item: 'rs:water_rune',
        amount: 25,
    }),
    sign('scorpio', 3053, `Scorpio the scorpion.\nThe scorpion gives you poison from it's sting.`, { item: 'rs:weapon_poison', amount: 1 }),
    sign('leo', 3054, `Leo the lion.\nThe power of the lion has increased your hitpoints.`, { skill: 'hitpoints' }),
    sign('aries', 3055, `Aries the ram.\nThe ram's strength improves your attack abilites.`, { skill: 'attack' }),
    sign('sagittarius', 3057, `Sagittarius the Centaur.\nThe Gods award you a maple longbow.`, { item: 'rs:maple_longbow', amount: 1 }),
    sign('gemini', 3058, `Gemini the twins.\nThe double nature of Gemini awards you a two-handed weapon.`, {
        item: 'rs:black_2h_sword',
        amount: 1,
    }),
    sign('pisces', 3059, `Pisces the fish.\nThe gods rain food from the sea on you.`, { item: 'rs:tuna', amount: 3 }),
    sign('taurus', 3060, `Taurus the bull.\nYou are given the strength of a bull.`, { item: 'rs:super_strength_1', amount: 1 }),
    sign('cancer', 3061, `Cancer the crab.\nThe armoured crab gives you an amulet of defence.`, {
        item: 'rs:amulet_of_defence',
        amount: 1,
    }),
];
const signOf = (name: string | null): Sign => SIGNS.find(each => each.name === name) ?? SIGNS[0];
const AFTERWARDS = signOf('scorpio');

const SIGN_XP = 875;
const CRAFTING_XP = 2250;
/** What the quest gives when it is done: the sign's gift, and to everybody the Crafting and a sapphire (UNVERIFIED, MF-198: that the stone comes on top). */
export const givesRewards = (player: Player): void => {
    const { gift } = signOf(stateOf(player).sign);
    const gives = (item: string): void => giveOrDrop(player, { itemId: gameId(item), amount: 1 });
    if ('skill' in gift) {
        player.skills.addExp(gift.skill, SIGN_XP);
    } else if (gift.item.endsWith('_rune')) {
        giveOrDrop(player, { itemId: gameId(gift.item), amount: gift.amount });
    } else {
        for (let given = 0; given < gift.amount; given++) {
            gives(gift.item);
        }
    }
    player.skills.addExp('crafting', CRAFTING_XP);
    gives('rs:uncut_sapphire');
};

const professorNear = (player: Player): Npc | undefined => nearestTo(player.position, player, DOME_PROFESSOR, HEARS_WITHIN);

const tellsOfSign = (player: Player): DialogueTree => {
    const { says } = signOf(stateOf(player).sign);
    const names: DialogueTree = [
        professor => [Mood.happy, `The constellation you saw was...`],
        professor => [Mood.happy, says],
        execute(() => {
            if (stageOf(player) === Stage.mayLook) {
                player.setQuestProgress(QUEST_ID, 'complete');
            }
        }),
        professor => [Mood.happy, `By Saradomin's earlobes!\nYou must be a friend of the gods indeed.`],
        professor => [Mood.happy, `Look in your backpack for your reward,\nin payment for your work.`],
    ];
    return [
        options => [
            `I can see a constellation.`,
            [
                player => [Mood.happy, `I can see a constellation.`],
                professor => [Mood.happy, `Yes, with this device\nthe heavens are opened to us...`],
                ...names,
            ],
            `What am I looking at?`,
            [player => [Mood.quiz, `What am I looking at?`], professor => [Mood.happy, `This is the revealed sky.`], ...names],
        ],
    ];
};

const seesSign = (player: Player, { model }: Sign): void => {
    player.sendMessage('You look through the telescope.');
    player.interfaceState.openWidget(VIEW.widgetId, { slot: 'screen' });
    player.outgoingPackets.updateWidgetModel1(VIEW.widgetId, VIEW.sign, model);
};

/** Another sign with every look, until he has spoken of one: once the window is shut he does so by himself, to whoever is still there. */
export const looksThrough = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await waitsThere(player, LOOKS_FOR))) {
        return;
    }
    if (isDone(player)) {
        seesSign(player, AFTERWARDS);
        return;
    }
    const professor = professorNear(player);
    if (stageOf(player) < Stage.mayLook || !professor) {
        player.sendMessage('It seems the telescope is not operational at the moment.');
        return;
    }
    const heard = await dialogue(
        [player, { npc: professor, key: 'professor' }],
        [professor => [Mood.happy, `Well done, well done!!\nLet's see what the stars have in store for us today.`]],
    );
    if (!heard) {
        return;
    }
    const seen = SIGNS[Math.floor(random() * SIGNS.length)];
    update(player, { sign: seen.name });
    seesSign(player, seen);
    void player.showWhenFree(
        () => {
            const professor = professorNear(player);
            if (professor && stageOf(player) === Stage.mayLook) {
                void dialogue([player, { npc: professor, key: 'professor' }], tellsOfSign(player));
            }
        },
        { wait: 0 },
    );
};

const wordFor = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [
            professor => [Mood.happy, `Hello friend.\nThe stars hold many secrets.`],
            professor => [Mood.happy, `The moon rises in Scorpio...`],
        ];
    }
    switch (stageOf(player)) {
        case Stage.notStarted:
            return [
                professor => [Mood.sad, `Hello friend. This is my poor telescope.\nIt's been tampered with and is not working.`],
                professor => [
                    Mood.neutral,
                    `If you're good at crafting,\nI would appreciate your help!\nCome to the reception if you can.`,
                ],
            ];
        case Stage.mayLook:
            return [professor => [Mood.happy, `Hello friend.\nIt's time to use the telescope.`]];
        default:
            return [
                professor => [
                    Mood.neutral,
                    `Hello friend.\nI hope you get all the parts soon.\nReturn to the reception\nwhen you have the things I need.`,
                ],
            ];
    }
};
export const talkInDome = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'professor' }], wordFor(player));
};
