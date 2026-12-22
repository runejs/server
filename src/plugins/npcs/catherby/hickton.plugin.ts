import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Hickton of Hickton's Archery Store, Catherby (575), the Skillcape of Fletching's seller from 18 Oct 2006. His
 * greeting and choices are the OSRS wiki's Transcript:Hickton (rev 15014262) and Lost City 377's hickton.rs2 (377 work,
 * its moods): "Yes, please." opens the shop at once (the script has a player line first). The transcript's "Can you
 * tell me about your cape?" is OSRS's perk talk (3 Dec 2015) and goes; to a player with 99 Fletching he sells the cape
 * as 2009scape's HicktonDialogue (2009 game, before perks) has it: "Can I buy a Skillcape of Fletching?", "You will have
 * to pay a fee of 99,000 gp.", "There you go! Enjoy.", and its refusals (research NS-32). Those lines take the neutral
 * face (2009scape gives none; marked). Trade is the shops plugin's.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'hickton' }];
    let next: 'shop' | 'cape' | null = null;
    const choices = [
        `Yes, please.`,
        [execute(() => (next = 'shop'))],
        `No, I prefer to bash things close up.`,
        [player => [Mood.neutral, `No, I prefer to bash things close up.`]],
    ];
    await dialogue(participants, [
        hickton => [Mood.neutral, `Welcome to Hickton's Archery Store. Do you want to see my wares?`],
        options => [
            ...(isMaster(player, 'fletching')
                ? [
                      // UNVERIFIED (MT-2): the sale is 2009scape's (the 2009 game), its faces neutral: no source of 2006 has it. A 2006-07
                      // screenshot or guide would settle it.
                      `Can I buy a Skillcape of Fletching?`,
                      [
                          player => [Mood.neutral, `Can I buy a Skillcape of Fletching?`],
                          hickton => [Mood.neutral, `You will have to pay a fee of 99,000 gp.`],
                          options => [
                              `Yes, here you go.`,
                              [player => [Mood.neutral, `Yes, here you go.`], execute(() => (next = 'cape'))],
                              `No, thanks.`,
                              [],
                          ],
                      ],
                  ]
                : []),
            ...choices,
        ],
    ]);

    if (next === 'shop') {
        findShop('rs:shop/archeryshop2')?.open(player);
    } else if (next === 'cape') {
        if (!hasRoomForSkillcape(player)) {
            await dialogue(participants, [player => [Mood.neutral, `Sorry, I don't seem to have inventory space.`]]);
            return;
        }
        if (!canAffordSkillcape(player)) {
            await dialogue(participants, [player => [Mood.neutral, `Sorry, I don't seem to have enough coins with me at this time.`]]);
            return;
        }
        sellSkillcape(player, 'fletching', 'rs:fletching_hood');
        await dialogue(participants, [hickton => [Mood.neutral, `There you go! Enjoy.`]]);
    }
};

export default {
    pluginId: 'rs:hickton',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:hickton', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
