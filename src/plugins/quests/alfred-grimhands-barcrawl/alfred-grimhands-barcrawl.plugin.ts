import { widgets } from '@engine/config/config-handler';
import { Quest } from '@engine/world/actor/player/quest';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { talkToBlueMoonBartender } from './blue-moon-inn';
import { readCard } from './card';
import { talkToDeadMansChestBartender } from './dead-mans-chest';
import { talkToDragonInnBartender } from './dragon-inn';
import { cardOnBarkeeper } from './drinks';
import { talkToFlyingHorseBartender } from './flying-horse-inn';
import { talkToForestersArmsBartender } from './foresters-arms';
import { talkToGuard } from './guard';
import { talkToJollyBoarBartender } from './jolly-boar-inn';
import { talkToZambo } from './karamja-spirits';
import { barcrawlFirst, underWayTalk } from './pub';
import { talkToRisingSunBarmaid } from './rising-sun';
import { talkToRustyAnchorBartender } from './rusty-anchor';
import { type BarId, GUARD, QUEST_ID } from './stages';

/**
 * Each bar's barkeepers by NPC key (several are a "Bartender" each, told apart by id): 2004scape's names and ids,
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

const cardOn = (bar: BarId) => ({
    type: 'item_on_npc',
    npcs: BARKEEPERS[bar],
    itemIds: 'rs:barcrawl_card',
    walkTo: true,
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
        underWayTalk(BARKEEPERS.blueMoon, talkToBlueMoonBartender),
        barcrawlFirst(BARKEEPERS.blurberry, 'blurberry'),
        ...classicTalkHooks(BARKEEPERS.deadMansChest, QUEST_ID, talkToDeadMansChestBartender),
        ...classicTalkHooks(BARKEEPERS.dragonInn, QUEST_ID, talkToDragonInnBartender),
        ...classicTalkHooks(BARKEEPERS.flyingHorse, QUEST_ID, talkToFlyingHorseBartender),
        ...classicTalkHooks(BARKEEPERS.forestersArms, QUEST_ID, talkToForestersArmsBartender),
        ...classicTalkHooks(BARKEEPERS.jollyBoar, QUEST_ID, talkToJollyBoarBartender),
        ...classicTalkHooks(BARKEEPERS.karamjaSpirits, QUEST_ID, talkToZambo),
        ...classicTalkHooks(BARKEEPERS.risingSun, QUEST_ID, talkToRisingSunBarmaid),
        ...classicTalkHooks(BARKEEPERS.rustyAnchor, QUEST_ID, talkToRustyAnchorBartender),
        ...(Object.keys(BARKEEPERS) as BarId[]).map(cardOn),
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: 'rs:barcrawl_card', options: 'read', handler: readCard },
    ],
};
