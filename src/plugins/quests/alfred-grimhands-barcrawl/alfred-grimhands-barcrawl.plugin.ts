import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { Quest } from '@engine/world/actor/player/quest';
import { offerChoice } from '@plugins/npcs/extra-choices';
import { ACROSS_THE_BAR } from '@plugins/npcs/falador/rising-sun.plugin';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { readCard } from './card';
import { BARMAN_ASKED, askBarman, cardOnBarkeeper, cardOnBarman, orderBarcrawlDrink } from './drinks';
import { talkToGuard } from './guard';
import { BARS, type BarId, CARD, GUARD, QUEST_ID, offersBarcrawl } from './stages';

/**
 * Each bar's barkeepers by NPC key (several are a "Bartender" each, told apart by id): Lost City 377's names and ids,
 * which the 435 cache has the same.
 */
const BARKEEPERS: Record<BarId, string[]> = {
    // bluemoon_bartender, 733
    blueMoon: ['rs:blue_moon_inn_bartender'],
    // blurberry, 848
    blurberry: ['rs:blurberry'],
    // deadmans_bartender, 735
    deadMansChest: ['rs:bartender:735'],
    // dragon_bartender, 739
    dragonInn: ['rs:bartender:739'],
    // flyinghorse_bartender, 738
    flyingHorse: ['rs:bartender:738'],
    // foresters_bartender, 737
    forestersArms: ['rs:bartender:737'],
    // jollyboar_bartender, 731
    jollyBoar: ['rs:bartender'],
    // zambo, 568
    karamjaSpirits: ['rs:zambo'],
    // Lost City 377's risingsun_barmaid (736, Emily) and risingsun_barmaid2 (3217, Kaylee); risingsun_barmaid3 (3218,
    // Tina, upstairs) has no script there, but serves the barcrawl in OSRS
    risingSun: ['rs:emily', 'rs:kaylee', 'rs:tina'],
    // rustyanchor_bartender, 734
    rustyAnchor: ['rs:rusty_anchor_bartender'],
};

/** The choice in each barkeeper's own talk, as Lost City 377 writes it. Blurberry has no other talk: he asks for the card at once. */
const CHOICES: Record<Exclude<BarId, 'blurberry'>, string> = {
    blueMoon: "I'm doing Alfred Grimhand's Barcrawl.",
    deadMansChest: "I'm doing Alfred Grimhand's barcrawl.",
    dragonInn: "I'm doing Alfred Grimhand's Barcrawl.",
    flyingHorse: "I'm doing Alfred Grimhand's Barcrawl.",
    forestersArms: "I'm doing Alfred Grimhand's Barcrawl.",
    jollyBoar: "I'm doing Alfred Grimhands Barcrawl.",
    karamjaSpirits: "I'm doing Alfred Grimhand's barcrawl.",
    risingSun: "I'm doing Alfred Grimhand's Barcrawl.",
    rustyAnchor: "I'm doing Alfred Grimhand's barcrawl.",
};
const BARMAN = 'rs:barman:849';

for (const [bar, label] of Object.entries(CHOICES) as [keyof typeof CHOICES, string][]) {
    offerChoice(`barcrawl:${bar}`, BARKEEPERS[bar], (player, npc) =>
        offersBarcrawl(player, bar) ? { label, chosen: () => orderBarcrawlDrink(player, npc, bar) } : undefined,
    );
}
offerChoice('barcrawl:barman', [BARMAN], (player, npc) =>
    offersBarcrawl(player, 'blurberry') ? { label: BARMAN_ASKED, chosen: () => askBarman(player, npc) } : undefined,
);

/** Blurberry, for a player he may still serve; anyone else is left to whoever answers for him, or to the game's usual answer. */
export const blurberryFirst: NpcInteractionActionHook = {
    type: 'npc_interaction',
    npcs: BARKEEPERS.blurberry,
    options: 'talk-to',
    walkTo: true,
    priority: 10,
    mayPass: true,
    handler: ({ player, npc, fallback }) => {
        if (offersBarcrawl(player, 'blurberry')) {
            return orderBarcrawlDrink(player, npc, 'blurberry');
        }
        if (fallback) {
            return PASS;
        }
        player.sendMessage('Nothing interesting happens.');
    },
};

const cardOn = (bar: BarId) => ({
    type: 'item_on_npc',
    npcs: BARKEEPERS[bar],
    itemIds: CARD,
    walkTo: true,
    approachRange: bar === 'risingSun' ? ACROSS_THE_BAR : undefined,
    handler: cardOnBarkeeper(bar),
});

export default {
    pluginId: 'rs:alfred_grimhands_barcrawl',
    quests: [
        // A miniquest: no line in the 2006 quest tab (interface 274 has none for it), no points, no scroll
        new Quest({ id: QUEST_ID, name: "Alfred Grimhand's Barcrawl", points: 0, journalHandler: {}, onComplete: {} }),
    ],
    hooks: [
        ...classicTalkHooks(GUARD, QUEST_ID, talkToGuard),
        blurberryFirst,
        ...BARS.map(cardOn),
        { type: 'item_on_npc', npcs: BARMAN, itemIds: CARD, walkTo: true, handler: cardOnBarman },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: CARD, options: 'read', handler: readCard },
    ],
};
