import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { isPlayer } from '@engine/world/actor/util';
import { dropFor, ownsAny } from '@plugins/combat/core/drop-for';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { Item, Stage, carries, isDone, stageOf } from './stages';

/** The disciples before the temple, and the demons who keep Iban's shadow: iban_disciple.rs2, othainian.rs2, doomion.rs2, holthion.rs2. The question marks are Lost City's, who looked at each. */
const HAILS: DialogueTree[] = [
    [
        disciple => [Mood.neutral, `Hail the great one, my lord Iban. I die for you again and again.`],
        player => [Mood.confused, `Is that possible ?`],
        disciple => [Mood.neutral, `Under Iban anything is possible. Death is only the beginning.`],
    ],
    [disciple => [Mood.neutral, `Iban is our father, our guide. Soon he will rule all life.`]],
    [disciple => [Mood.neutral, `Som Molica Aniul Demonte.`], player => [Mood.confused, `Pardon ?`]],
    [disciple => [Mood.neutral, `Succumb to the might of Iban, the ruler of this world.`]],
    [],
];
export const talkToDisciple: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'disciple' }];
    if (player.isItemEquipped(Item.robeTop) && player.isItemEquipped(Item.robeSkirt)) {
        await dialogue(speakers, [player => [Mood.happy, `Hi.`], ...HAILS[randomBetween(0, HAILS.length - 1)]]);
        return;
    }
    const heard = await dialogue(speakers, [player => [Mood.happy, `Hi.`], disciple => [Mood.angry, `An impostor... Die, scum!`]]);
    if (heard) {
        turnOn(npc, player);
    }
};
/** The staff, broken, for whoever has done the quest and has neither it nor a whole one any more. */
export const discipleDies: npcDeathActionHandler = ({ npc, killer }) => {
    if (killer && isPlayer(killer) && isDone(killer) && ![Item.staff, Item.brokenStaff].some(staff => ownsAny(killer, staff))) {
        dropFor(npc, killer, Item.brokenStaff);
    }
};

const AMULETS: Record<string, string> = {
    'rs:othainian': 'rs:amulet_of_othanian',
    'rs:doomion': 'rs:amulet_of_doomion',
    'rs:holthion': 'rs:amulet_of_holthion',
};
export const DEMONS = Object.keys(AMULETS);
export const ALL_AMULETS = Object.values(AMULETS);
export const demonDies: npcDeathActionHandler = ({ npc, killer }) => {
    const amulet = AMULETS[npc.key];
    if (killer && isPlayer(killer) && stageOf(killer) === Stage.hasDoll && !carries(killer, amulet)) {
        dropFor(npc, killer, amulet);
    }
};
