import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { comesFor } from '@plugins/quests/own-foe';
import { waitsThere } from '@plugins/quests/waits-there';
import { goesFor } from './talk';
import { gives } from './things';

/** Two chests in Gu'Tanoth's streets, to be opened by anybody: quest_itwatchtower.rs2. */
export const SPIDER_CHEST = 2826;
export const LUCKY_CHEST = 2827;
const OPEN = 378;
const STANDS_OPEN = 300;
const BENDS = 536;
const STAYS = 1000;

interface Content {
    gives?: string;
    foe?: string;
    mood: Emote;
    says: string;
}
const CONTENTS: readonly Content[] = [
    { gives: 'rs:emerald', mood: Mood.happy, says: `Wow, look at the size of this emerald!` },
    { gives: 'rs:burnt_fish:343', mood: Mood.sad, says: `Burnt fish - why did I bother?` },
    { gives: 'rs:rotten_apple', mood: Mood.neutral, says: `Oh dear, I bet these apples taste disgusting.` },
    { gives: 'rs:bones', mood: Mood.bored, says: `Oh great, some bones!` },
    { foe: 'rs:chaos_dwarf', mood: Mood.quiz, says: `How on earth did this dwarf get in here?` },
    { foe: 'rs:rat', mood: Mood.shock, says: `Ugh! a dirty rat!` },
    { foe: 'rs:scorpion', mood: Mood.shock, says: `Hey! A scorpion is in here!` },
    { foe: 'rs:poison_spider', mood: Mood.shock, says: `Oh no, not one of these spider things!` },
];

const jumpsOut = async (player: Player, foe: string, at: Position): Promise<void> => {
    const npc = await comesFor(player, foe, { refusal: '', stays: STAYS, at });
    if (npc) {
        goesFor(npc, player);
    }
};
export const opensCityChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(BENDS);
    player.playSound('rs:sound/chest_open');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    void showStage(player.instance, object, OPEN, STANDS_OPEN);
    if (object.objectId === SPIDER_CHEST) {
        player.sendMessage('Ahh! There is a spider inside.');
        player.sendMessage(`Someone's idea of a joke...`);
        await jumpsOut(player, 'rs:poison_spider', player.position.copy());
        return;
    }
    const content = CONTENTS[randomBetween(0, CONTENTS.length - 1)];
    if (content.gives) {
        gives(player, content.gives);
    }
    if (content.foe) {
        await jumpsOut(player, content.foe, freeTileAround(player, player.position, 1, 1) ?? player.position.copy());
    }
    await dialogue([player], [player => [content.mood, content.says]]);
};
