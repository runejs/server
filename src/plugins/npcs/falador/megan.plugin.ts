import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Megan, the Party Room's barmaid, Falador. Her talk is the OSRS wiki's Transcript:Megan (rev 15127546), which Lost City
 * 377's partyroom_megan.rs2 (289's) matches but for the "sir" and "ma'am", which OSRS had too until it dropped them; the moods,
 * the beer's item box and the dance (partyroom_dance, 784, by both at once) are the script's.
 */
const BEER_PRICE = 2;
const PARTYROOM_DANCE = 784;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'megan' }];
    let next: 'beer' | 'dance' | null = null;
    await dialogue(participants, [
        megan => [Mood.happy, `Hi! I'm Megan. Welcome to the Party Room!`],
        options => [
            `One beer please Megan!`,
            [
                player => [Mood.happy, `One beer please Megan!`],
                megan => [Mood.happy, `Coming right up ${player.appearance.gender === 0 ? 'sir' : `ma'am`}! That's two gold please.`],
                execute(() => (next = 'beer')),
            ],
            `Can you dance, Megan?`,
            [
                player => [Mood.confused, `Can you dance, Megan?`],
                megan => [Mood.happy, `Can I dance?!`],
                megan => [Mood.laugh, `CAN I dance?!!`],
                player => [Mood.happy, `Dance with me Megan!`],
                execute(() => (next = 'dance')),
            ],
            `Do you have any news?`,
            [
                player => [Mood.neutral, `Do you have any news?`],
                megan => [Mood.neutral, `Not at the moment. I've heard that the known world is expanding as new places are discovered.`],
                megan => [Mood.happy, `These are exciting times indeed!`],
            ],
        ],
    ]);

    if (next === 'dance') {
        player.playAnimation(PARTYROOM_DANCE);
        npc.playAnimation(PARTYROOM_DANCE);
    } else if (next === 'beer') {
        if (coinsHeld(player) < BEER_PRICE) {
            await dialogue(participants, [player => [Mood.sad, `I'm sorry but I don't have enough money!`]]);
            return;
        }
        payCoins(player, BEER_PRICE);
        giveOrDrop(player, { itemId: gameId('rs:beer'), amount: 1 });
        await dialogue(participants, [item => ['rs:beer', `Megan has given you a beer.`]]);
    }
};

export default {
    pluginId: 'rs:megan',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:megan', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
