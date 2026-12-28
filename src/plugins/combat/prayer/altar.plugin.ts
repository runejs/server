import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { prayAtAltar } from './prayers';

/**
 * The altars with a Pray-at option in the 435 cache (LC 377's `prayer_altar` category; plans/server/review/prayer.md
 * PR-8, P10): churches and chapels, the chaos altars (411 is the Wilderness Chaos Temple's, a plain recharge in 2006),
 * the Altar of Guthix, the tribal and gorilla statues and Elidinis' statuette. The Edgeville
 * Monastery's (2640) recharges to two over the level (PR-11), and so does the Altar of nature under Mort Myre (3521). The ancient altar in the Jaldraocht pyramid (6552) changes
 * the spellbook instead (`spellbook.plugin.ts`).
 *
 * By the number the map has, which is the one a click names: Entrana's (10638) and Elidinis' (10389) show as others by a
 * quest's varbit. altar.test.ts holds the list to the map.
 */
export const ALTARS = [
    'rs:object/61',
    'rs:object/409',
    'rs:object/410',
    'rs:object/411',
    'rs:object/3863',
    'rs:object/4008',
    'rs:object/4859',
    'rs:object/8749',
    'rs:object/10638',
    'rs:object/18254',
];
export const MONASTERY = 'rs:object/2640';
/**
 * The chaos altar of the Yanille Agility dungeon, the only one of its number, which stands over a trap door: the way down among the poison
 * spiders, where a hard clue sends the player ("go deep, deep down until you need an antidote"). Lost City 377's agility_dungeon.rs2, which
 * plays no movement here; the OSRS wiki's Yanille Agility Dungeon has the fall and its "up to 15 damage".
 */
export const TRAPPED = 'rs:object/412';
const TRAP_TICKS = 4;
const SPIDER_PIT = new Position(2588, 9573, 0);
const TRAP_SOUND = 'rs:sound/door_open';
/** The one Filliman Tarlock's grotto becomes: Lost City 377's quest_druidspirit.rs2, a film of 17 October 2007 (9FWqA3_PG0c) and tip.it (4 July 2006). */
export const NATURE = 'rs:object/3521';
/** On film, 14 June 2006 (UEqPwZpZPOk, 0:00), and in OSRS (1846 t4473). */
const RECHARGED_AT_NATURE = 'You recharge your prayer points at the altar of nature.';
const BOOST = 2;
/**
 * Elidinis' shrine in Nardah, once Spirits of the Elid has put her statuette back, which "gives you some hitpoints over your maximum" (tip.it, 7 December 2005):
 * from 99 to 106, 4 of 4 in OSRS 333 and 1788, whether there was prayer to recharge or not.
 *
 * UNVERIFIED (SE-I): that it is seven at every level, which nobody recorded but at 99. And Old School's shrine gives back the special attack too (333, t2326), and says
 * "You feel invigorated." when it has given something back: neither is here, for no source of the time has it. A recording at a lower level and a film of 2005-07
 * would settle them.
 */
export const SHRINE = 'rs:object/10389';
const HEALTHIER = 7;

/**
 * The player's praying animation.
 */
const PRAY = 645;

const pray: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY);
};

const prayAtMonastery: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY, player.skills.prayer.levelForExp + BOOST);
};

const prayAtNature: objectInteractionActionHandler = ({ player }) => {
    const { level, levelForExp } = player.skills.prayer;
    if (level >= levelForExp + BOOST) {
        player.sendMessage('You have already boosted your prayer points.');
        return;
    }
    prayAtAltar(player, PRAY, levelForExp + BOOST, RECHARGED_AT_NATURE);
};

const prayAtShrine: objectInteractionActionHandler = ({ player }) => {
    prayAtAltar(player, PRAY);
    const { hitpoints } = player.skills;
    const healthier = hitpoints.levelForExp + HEALTHIER;
    if (hitpoints.level < healthier) {
        setHitpoints(player, healthier);
    }
    player.sendMessage('You feel much healthier after praying in the shrine.');
};

/** The trap opens on whoever has prayed, and on whoever had nothing to pray for. */
const prayOverTrap: objectInteractionActionHandler = async ({ player }) => {
    prayAtAltar(player);
    try {
        await player.delayManager.scriptDelay(TRAP_TICKS - 1);
    } catch {
        return;
    }
    player.sendMessage('Suddenly a trap door opens beneath you...');
    player.teleport(SPIDER_PIT.copy());
    player.playSound(TRAP_SOUND);
    dealDamage(player, { damage: Math.floor((player.skills.hitpoints.levelForExp * 15) / 100) + 1, atOnce: true });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:prayer_altar',
    hooks: [
        { type: 'object_interaction', objectIds: ALTARS, options: ['pray-at', 'pray'], walkTo: true, handler: pray },
        { type: 'object_interaction', objectIds: MONASTERY, options: 'pray-at', walkTo: true, handler: prayAtMonastery },
        { type: 'object_interaction', objectIds: TRAPPED, options: 'pray-at', walkTo: true, handler: prayOverTrap },
        { type: 'object_interaction', objectIds: SHRINE, options: 'pray-at', walkTo: true, handler: prayAtShrine },
        { type: 'object_interaction', objectIds: NATURE, options: 'pray-at', walkTo: true, handler: prayAtNature },
    ],
};

export default plugin;
