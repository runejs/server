import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import type { World } from '@engine/world/world';
import { type CombatSpell, SPELLBOOK_WIDGET, canCast, consumeRunes, setMaxHitModifier } from '@plugins/combat/core/spells';
import { ArenaStage, arenaStageOf, mageArenaOf } from './state';

/**
 * Charge, from 2004scape's `charge.rs2`, cast as live OSRS recordings show it: once the Mage Arena's Chamber Guardian
 * has given the player a god staff, it charges them for 350 runs of a two-tick timer (seven minutes), and while it
 * lasts a god spell cast in its god's cape and staff hits up to half again as high (2004scape's `scale(3, 2, max)`;
 * the recordings see Saradomin Strike reach 30 from 20). It cannot be cast again while more than 300 runs are left:
 * 2004scape leaves that rule out as "added sometime in 2005", which our late-2006 cache is after.
 */
const CHARGE: CombatSpell = {
    key: 'rs:charge',
    name: 'Charge',
    button: 41,
    level: 80,
    runes: { 'rs:fire_rune': 3, 'rs:blood_rune': 3, 'rs:air_rune': 3 },
    experience: 180,
    graphics: { impact: -1 },
};
// 350 runs of a two-tick timer
const CHARGE_TICKS = 700;
// More than 300 runs left: cast too recently to cast again
const RECAST_AFTER_TICKS = 600;
const CAST_ANIMATION = 811;
const CAST_GRAPHIC = 111;
const CHARGE_SOUND = 1651;
// UNVERIFIED (MT-64), heard in no recording and on no film: charge_gone by Lost City 377 alone.
const CHARGE_GONE_SOUND = 1650;

const GOD_GEAR: Record<string, { cape: string; staff: string }> = {
    'rs:saradomin_strike': { cape: 'rs:saradomin_cape', staff: 'rs:saradomin_staff' },
    'rs:claws_of_guthix': { cape: 'rs:guthix_cape', staff: 'rs:guthix_staff' },
    'rs:flames_of_zamorak': { cape: 'rs:zamorak_cape', staff: 'rs:zamorak_staff' },
};

export const chargeTicksLeft = (player: Player): number => mageArenaOf(player).charge ?? 0;

const wears = (player: Player, key: string): boolean => player.equipment.items.some(item => item?.itemId === findItem(key)?.gameId);

const castCharge = (player: Player): void => {
    player.interfaceState.closeAllSlots();
    if (arenaStageOf(player) < ArenaStage.StaffGiven) {
        player.sendMessage('This spell can only be learnt in the Mage Arena.');
        return;
    }
    if (chargeTicksLeft(player) > RECAST_AFTER_TICKS) {
        player.sendMessage("You can't recast that yet, your current Charge is too strong.");
        return;
    }
    if (!canCast(player, CHARGE)) {
        return;
    }
    mageArenaOf(player).charge = CHARGE_TICKS;
    player.sendMessage('You feel charged with magic power.');
    player.playAnimation(CAST_ANIMATION);
    player.playGraphics({ id: CAST_GRAPHIC, height: 128, delay: 32 });
    player.playSound(CHARGE_SOUND);
    consumeRunes(player, CHARGE);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.skills.addExp(Skill.MAGIC, CHARGE.experience);
};

/**
 * Charged, a god spell in its god's cape and staff hits half again as high.
 */
setMaxHitModifier('charge', (caster, spell, maxHit) => {
    const gear = GOD_GEAR[spell.key];
    return gear && chargeTicksLeft(caster) > 0 && wears(caster, gear.cape) && wears(caster, gear.staff)
        ? Math.floor((maxHit * 3) / 2)
        : maxHit;
});

const followed = new WeakSet<World>();

/**
 * Counts down every logged-in player's Charge at the end of each tick of the world; kept in the save, it waits out
 * a logout. It runs beside the players, not in their tick queues, where a task would hold up their dialogues.
 *
 * UNVERIFIED (CW-129): that its end is told in the middle of a talk or behind a window. Lost City 377's plain timer waits for them, as five others of
 * its do that OSRS records going on. A recording of its end with either open would settle it.
 */
const followCharges = (world: World): void => {
    if (followed.has(world)) {
        return;
    }
    followed.add(world);
    world.tickComplete.subscribe(() => {
        for (const player of world.playerList) {
            const left = player ? chargeTicksLeft(player) : 0;
            if (!player || left <= 0) {
                continue;
            }
            if (left > 1) {
                mageArenaOf(player).charge = left - 1;
                continue;
            }
            delete mageArenaOf(player).charge;
            player.sendMessage('Your magical charge fades away.');
            player.playSound(CHARGE_GONE_SOUND);
        }
    });
};

const button: buttonActionHandler = ({ player }) => castCharge(player);
const onLogin: playerInitActionHandler = () => followCharges(activeWorld);

const plugin: ContentPlugin = {
    pluginId: 'rs:charge',
    hooks: [
        { type: 'button', widgetId: SPELLBOOK_WIDGET, buttonIds: [CHARGE.button], handler: button },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
