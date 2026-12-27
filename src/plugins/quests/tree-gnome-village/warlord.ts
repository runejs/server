import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { PickupRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, ORBS, Stage, goesFrom, orbsAreBack, owns, stageOf } from './stages';

/** The Khazard warlord in the hills west of West Ardougne, who has the other two orbs: khazard_warlord.rs2. UNVERIFIED (CQ-120). */
const says = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.foundOrb:
            return [
                player => [Mood.happy, `Hello there.`],
                warlord => [Mood.angry, `You think you're so clever.\nYou know nothing!`],
                player => [Mood.quiz, `What?`],
                warlord => [Mood.angry, `I'll crush you and those pesky little green men!`],
            ];
        case Stage.returnedOrb:
            return [
                player => [Mood.angry, `You there, stop!`],
                warlord => [Mood.angry, `Go back to your pesky little green friends.`],
                player => [Mood.angry, `I've come for the orbs.`],
                warlord => [Mood.angry, `You're out of your depth traveller.\nThese orbs are part of a much larger picture.`],
                player => [Mood.angry, `They're stolen goods,\nnow give them here!`],
                warlord => [Mood.angry, `Ha, you really think you stand a chance?\nI'll crush you.`],
            ];
        case Stage.beatWarlord:
        case COMPLETE:
            return [
                player => [Mood.shock, `I thought I killed you?`],
                warlord => [
                    Mood.angry,
                    `Fool, warriors blessed by Khazard don't die.\nYou can't kill that which is already dead.\nHowever I can kill you!`,
                ],
            ];
        default:
            return [
                player => [Mood.happy, `Hello, how are you?`],
                warlord => [Mood.angry, `Don't speak to me you insignificant wretch!\nDie in the name of Khazard!`],
            ];
    }
};

export const talkToWarlord = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if ((await dialogue([player, { npc, key: 'warlord' }], says(player))) && npc.exists) {
        turnOn(npc, player);
    }
};

const FALLS: DialogueTree = [
    text =>
        `As the warlord falls to the ground, a ghostly vapour\nfloats upwards from his battle-worn armour. Out of sight\nyou hear a shrill scream in the still air of the valley.`,
];
const FALLS_WITH_ORBS: DialogueTree = [
    text =>
        `As the warlord falls to the ground, a ghostly vapour\nfloats upwards from his battle worn armour. Out of sight\nyou hear a shrill scream in the still air of the valley.\nYou search his satchel and find the orbs of protection.`,
];
/** He is gone from the world once this returns, and so it waits for no box. */
export const warlordIsKilled: npcDeathActionHandler = ({ killer: player }) => {
    if (!player || !isPlayer(player)) {
        return;
    }
    const stage = stageOf(player);
    if ((stage !== Stage.returnedOrb && stage !== Stage.beatWarlord) || orbsAreBack(player)) {
        return;
    }
    const hadOrbs = owns(player, ORBS);
    if (!hadOrbs) {
        goesFrom(player, Stage.returnedOrb, Stage.beatWarlord);
        giveOrDrop(player, { itemId: gameId(ORBS), amount: 1 });
    }
    void player.showWhenFree(() => void dialogue([player], hadOrbs ? FALLS : FALLS_WITH_ORBS), { wait: 0 });
};

/** Orbs that lie about, because they did not fit. */
export const mayTakeOrbs: PickupRule = (player, itemId) => {
    if (itemId !== gameId(ORBS)) {
        return undefined;
    }
    if (owns(player, ORBS)) {
        return ['You already have the orbs.'];
    }
    return stageOf(player) === COMPLETE ? [`King Bolren doesn't need anymore orbs from you.`] : undefined;
};
