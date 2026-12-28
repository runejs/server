import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { dropFor } from '@plugins/combat/core/drop-for';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, carries, gives, notes, notesOf, stageOf } from './stages';

/** The three paladins who have come as far as the great doors: sir_jerro.rs2, sir_carl.rs2, sir_harry.rs2. Each comes back, and anew with his badge. */
const PALADINS: Record<string, { badge: string; says: (player: Player) => DialogueTree }> = {
    'rs:sir_jerro': { badge: 'rs:paladin_s_badge', says: player => (notesOf(player).metJerro ? LEAVE_NOW : givesFood(player)) },
    'rs:sir_carl': {
        badge: 'rs:paladin_s_badge:1489',
        says: () => [player => [Mood.neutral, `Hello there.`], paladin => [Mood.neutral, `Take care down here, Evil things are abroad...`]],
    },
    'rs:sir_harry': {
        badge: 'rs:paladin_s_badge:1490',
        says: () => [player => [Mood.neutral, `Good day.`], paladin => [Mood.neutral, `Watch your back, the undead are about here...`]],
    },
};
export const PALADIN_KEYS = Object.keys(PALADINS);

const LEAVE_NOW: DialogueTree = [
    player => [Mood.happy, `Hello Paladin.`],
    paladin => [
        Mood.neutral,
        `You should leave this place now traveller, I heard the crashing of rocks further down the cavern. Iban must be restless.`,
    ],
    paladin => [
        Mood.neutral,
        `I doubt not that Zamorak still influences these caverns. A little further on lies the great door of Iban. We've tried everything, but it will not let us enter. Leave now before Iban awakes and it's too late.`,
    ],
];
const FOOD = ['rs:meat_pie:0', 'rs:meat_pie:0', 'rs:stew', 'rs:attack_potion_2', 'rs:bread', 'rs:bread', 'rs:prayer_potion_2'] as const;
const givesFood = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello Paladin.`],
    paladin => [Mood.confused, `Traveller, what are you doing in this most unholy place?`],
    player => [Mood.neutral, `I'm looking for safe route through the caverns, under order of King Lathas.`],
    paladin => [Mood.happy, `You've done well to get this far traveller, here eat...`],
    execute(() => {
        if (notesOf(player).metJerro) {
            return;
        }
        notes(player, { metJerro: true });
        FOOD.forEach(item => gives(player, item));
        player.sendMessage('The Paladin gives you some food.');
    }),
    player => [Mood.happy, `Great, thanks a lot.`],
];

export const talkToPaladin: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) < Stage.inCavern) {
        await dialogue([player, { npc, key: 'paladin' }], PALADINS[npc.key].says(player));
        return;
    }
    // Whoever has been through the doors has killed them once
    if (await dialogue([player, { npc, key: 'paladin' }], [player => [Mood.happy, `Hello.`]])) {
        npc.say('You again... die Zamorakian scum!');
        turnOn(npc, player);
    }
};

/** Whatever the killer has done, as long as they carry none like it. */
export const paladinDies: npcDeathActionHandler = ({ npc, killer }) => {
    const { badge } = PALADINS[npc.key];
    if (killer && isPlayer(killer) && !carries(killer, badge)) {
        dropFor(npc, killer, badge);
    }
};
