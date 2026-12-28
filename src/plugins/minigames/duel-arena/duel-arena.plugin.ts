import { PASS } from '@engine/action/hook/action-hook';
import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { playerInteractionActionHandler } from '@engine/action/pipe/player-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import { amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import { type Player, registerPlayerOption } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { setSpentAmmunitionRule } from '@plugins/combat/core/ammunition';
import { setSpellRule } from '@plugins/combat/core/effects';
import { type FightGround, setFightGround } from '@plugins/combat/core/pvp-terms';
import { setSpecialRule } from '@plugins/combat/core/specials';
import { wieldedWeapon } from '@plugins/combat/core/weapons';
import { setPrayerRule } from '@plugins/combat/prayer/prayers';
import { setDropRule } from '@plugins/items/item-rules';
import { logger } from '@runejs/common';
import { GROUNDS, RINGS, inChallengeArea, inRing } from './arenas';
import {
    accept,
    backFromRing,
    bringOut,
    challenge,
    clickRule,
    diedInRing,
    duelInRing,
    forfeit,
    makeWhole,
    opponentOf,
    stake,
    unstake,
} from './duel';
import { type DuelRule, RULES, SLOT_BUTTONS, hasRule, mayWear, meansRefusal } from './rules';
import { showBoard } from './scoreboard';
import { AXE_OVERLAY, CONFIRM_SCREEN, RULES_SCREEN, SIDE_PANEL } from './screens';
import { keepArrow, recover } from './stakes';

const CHALLENGE = 'Challenge';
const SCOREBOARD = 'rs:object/3192';
/** The trapdoors in the rings, and the flagged ways in to them. */
const WAYS_OUT = ['rs:object/3203', 'rs:object/3108', 'rs:object/3111', 'rs:object/3112', 'rs:object/3113', 'rs:object/3114'];

registerPlayerOption({ option: CHALLENGE, index: 0, placement: 'BOTTOM', onlyWhenShown: true });

/** The option and the axe go together, with where the player stands. */
const offerChallenge = (player: Player): void => {
    const here = inChallengeArea(player.position);
    // The Games Room gives the same option for itself
    player.showPlayerOption(CHALLENGE, here, 'duel-arena');
    if (here) {
        player.interfaceState.openScreenOverlayWidget(AXE_OVERLAY);
    } else {
        player.interfaceState.closeScreenOverlayWidget(AXE_OVERLAY);
    }
};

const crossed: areaEnterActionHandler & areaLeaveActionHandler = ({ player }) => offerChallenge(player);

/** One who was in a duel when the server stopped has what is theirs, and nobody is left in a ring with no duel to fight. */
const onLogin: playerInitActionHandler = ({ player }) => {
    try {
        recover(player);
    } catch (error) {
        // What was staked stays in their save, for a login after it has been put right
        logger.error(`${player.username} was in a duel, and how it ended cannot be read.`);
        logger.error(error);
    }
    if (inRing(player.position)) {
        // Whole at once, before the death they may have been saved in is taken up; moved once they are in the world
        makeWhole(player);
        void schedule(1).then(() => inRing(player.position) && !duelInRing(player) && bringOut(player));
    }
    offerChallenge(player);
};

const FUN_WEAPONS = /^rs:(flowers(:\d+)?|blue_flowers|red_flowers|rubber_chicken)$/;
// UNVERIFIED (DA-6): on no film of ours; Lost City 377 has the words as those of 2006
const ONLY_FUN = "This is a 'fun weapon' duel. You can only use flowers or a rubber chicken.";

/**
 * To whoever casts at somebody before the rings: on films of 1 August 2006 (deCcstuhnGA, 0:57) and 19 January 2008 (zcFLOWkTSIo, 0:00).
 *
 * UNVERIFIED (FL-7): "can not" or "cannot" in 2006, for the machine that read the older film has two words and the later one has one, as has Lost City
 * 377. A clear picture of the older film would settle it.
 */
const NOT_HERE = 'You cannot attack players in the challenge area.';

const ground: FightGround = (player, other, means) => {
    const duel = duelInRing(player);
    const theirs = duelInRing(other);
    if (!duel && !theirs) {
        return inChallengeArea(player.position) ? { refusal: NOT_HERE } : undefined;
    }
    if (!duel || duel !== theirs || opponentOf(duel, player) !== other) {
        // The rule is Jagex's (1956); the words are on film: CVKtfse2LvI, 12 July 2006, at 2:22
        return { refusal: 'You can only attack your opponent!' };
    }
    if (duel.stage !== 'fight') {
        // On film: video 64GEUr-lgS8, 4 December 2005, at 1:42
        return { refusal: 'The duel has not started yet!' };
    }
    const refusal = meansRefusal(duel.rules, means);
    if (refusal) {
        return { refusal };
    }
    if (hasRule(duel.rules, 'funWeapons') && (means !== 'melee' || !FUN_WEAPONS.test(wieldedWeapon(player)?.key ?? ''))) {
        return { refusal: ONLY_FUN };
    }
    return { allowed: true };
};

const NAME = 'duel-arena';

setFightGround(NAME, ground);

/** The line for a rule of the duel the player is in the ring for, or undefined. */
const underRule = (player: Player, rule: DuelRule, line: string): string | undefined => {
    const duel = duelInRing(player);
    return duel && hasRule(duel.rules, rule) ? line : undefined;
};

// On film: videos YkJQDvB14-U, 12 December 2006, at 5:32; 65hIrePdaM0, 23 January 2006, at 1:09; u2KZbLyCpgI, 24 September 2007, at 5:47
setSpecialRule(NAME, player => underRule(player, 'noSpecials', 'Use of special attacks has been turned off for this duel.'));
setPrayerRule(NAME, player => underRule(player, 'noPrayer', 'Use of prayer has been turned off for this duel.'));
setSpellRule(NAME, (caster, target, spell) =>
    spell.freeze && isPlayer(target) ? underRule(caster, 'noMovement', 'You can not use a hold spell in a no movement duel.') : undefined,
);

setEquipRule(NAME, (player, item) => {
    const duel = duelInRing(player);
    if (!duel) {
        return undefined;
    }
    if (!mayWear(duel.rules, item)) {
        // On film: video nRiXrgWEJ40, 25 July 2007, at 2:18
        return ["You can't equip that during this duel."];
    }
    const weapon = item.equipmentData?.equipmentSlot === 'main_hand';
    return weapon && hasRule(duel.rules, 'funWeapons') && !FUN_WEAPONS.test(item.key) ? [ONLY_FUN] : undefined;
});

// No arrow shot in a duel lies on the ground: nine shots in the archer's own film of 29 October 2006 (oA4wjmOPcpY, 0:09 to 0:26).
// UNVERIFIED (DA-8): that they go back to the archer at its end is Lost City 377's (duel_arena_finish.rs2). A film of 2006 with the
// quiver opened before and after a duel would settle it
setSpentAmmunitionRule(NAME, (player, arrow) => {
    if (!duelInRing(player)) {
        return false;
    }
    keepArrow(player, arrow);
    return true;
});

setDropRule(NAME, player => {
    if (!duelInRing(player)) {
        return false;
    }
    // UNVERIFIED (DA-4): that it is refused, and the words, are Lost City 377's. A film of an item dropped in a ring would settle it
    player.sendMessage('You cannot drop items here.');
    return true;
});

/**
 * Food and drink, before what each does: a refusal, or on to that. "Potions" is on a film put up on 15 September 2006 (pFcSLpaTPe8, 0:21).
 * UNVERIFIED (DA-3): that film's own title says 2004, and it stands alone; the words for food are Lost City 377's, after a picture. Another film
 * of 2005-07 of either refused would settle it.
 */
const consume =
    (rule: DuelRule, line: string): itemInteractionActionHandler =>
    ({ player }) => {
        const refusal = underRule(player, rule, line);
        if (refusal === undefined) {
            return PASS;
        }
        player.sendMessage(refusal);
    };

const deathRules: playerDeathRulesActionHandler = ({ player, rules }) => {
    const hospital = diedInRing(player);
    if (hospital) {
        // "If you die, you will only lose the items you staked" (Jagex's manual, 1956)
        rules.dropItems = false;
        rules.respawnAt = hospital;
        rules.tellKiller = false;
    }
};

const back: playerDeathActionHandler = ({ player }) => backFromRing(player);

const challenged: playerInteractionActionHandler = ({ player, otherPlayer }) => challenge(player, otherPlayer);
const staked: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withItemAmount(player, option, amount => stake(player, itemSlot, itemId, amount));
const unstaked: itemInteractionActionHandler = ({ player, itemId, itemSlot, option }) =>
    withItemAmount(player, option, amount => unstake(player, itemSlot, itemId, amount));
const clicked: buttonActionHandler = ({ player, buttonId }) => clickRule(player, buttonId);
const wayOut: objectInteractionActionHandler = ({ player }) => forfeit(player);
const board: objectInteractionActionHandler = ({ player }) => showBoard(player);

const plugin: ContentPlugin = {
    pluginId: 'rs:duel_arena',
    hooks: [
        // Before a death saved halfway is finished: a duel's is nobody's
        { type: 'player_init', priority: 100, handler: onLogin },
        { type: 'area_enter', areas: [GROUNDS, ...RINGS], handler: crossed },
        { type: 'area_leave', areas: [GROUNDS, ...RINGS], handler: crossed },
        { type: 'player_interaction', options: CHALLENGE.toLowerCase(), walkTo: true, handler: challenged },
        {
            type: 'button',
            widgetId: RULES_SCREEN.widgetId,
            buttonIds: [...Object.keys(SLOT_BUTTONS).map(Number), ...Object.values(RULES).flatMap(({ buttons }) => buttons)],
            handler: clicked,
        },
        { type: 'item_interaction', widgets: SIDE_PANEL, options: amountOptions('stake'), handler: staked },
        {
            type: 'item_interaction',
            widgets: { widgetId: RULES_SCREEN.widgetId, containerId: RULES_SCREEN.yourStake },
            options: amountOptions('remove'),
            handler: unstaked,
        },
        {
            type: 'button',
            widgetId: RULES_SCREEN.widgetId,
            buttonIds: [RULES_SCREEN.accept],
            handler: ({ player }) => accept(player, 'rules'),
        },
        {
            type: 'button',
            widgetId: CONFIRM_SCREEN.widgetId,
            buttonIds: [CONFIRM_SCREEN.accept],
            handler: ({ player }) => accept(player, 'confirm'),
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'eat',
            priority: 20,
            mayPass: true,
            handler: consume('noFood', 'Use of food has been turned off for this duel.'),
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'drink',
            priority: 20,
            mayPass: true,
            handler: consume('noDrinks', 'Use of potions has been turned off for this duel.'),
        },
        { type: 'player_death_rules', handler: deathRules },
        // After the respawn (10) and the prayers
        { type: 'player_death', priority: -10, handler: back },
        { type: 'object_interaction', objectIds: WAYS_OUT, options: 'forfeit', walkTo: true, handler: wayOut },
        { type: 'object_interaction', objectIds: SCOREBOARD, options: 'view', walkTo: true, handler: board },
    ],
};

export default plugin;
