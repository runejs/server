import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { onSpellCast, setCastRule } from '@plugins/combat/core/spells';
import { ArenaStage, CASTS_TO_LEARN, GOD_SPELLS, arenaStageOf, godSpellLearned, inMageArena, isGodSpell, mageArenaOf } from './state';

/**
 * Training in the arena, from 2004scape's god spell scripts and `battle_mage.rs2`: a god spell is cast outside the
 * arena only once enough casts inside have taught it, and the battle mages set upon those who have beaten Kolodion.
 * An admin command sets a player's way through the arena, for tests and game masters.
 */

const SPELL_NAME: Record<string, string> = {
    'rs:saradomin_strike': 'Saradomin Strike',
    'rs:claws_of_guthix': 'Claws of Guthix',
    'rs:flames_of_zamorak': 'Flames of Zamorak',
};

/**
 * Outside the arena a god spell waits on its casts inside.
 */
setCastRule('mage-arena', (player, spell) =>
    isGodSpell(spell.key) && !godSpellLearned(player, spell.key) && !inMageArena(player.position)
        ? ['You are not yet experienced enough to use this spell outside the', 'Mage Arena.']
        : undefined,
);

/**
 * Each cast of a god spell not yet learned counts toward it; the last frees it, with the game's lines.
 */
onSpellCast('mage-arena', (player, spell) => {
    if (!isGodSpell(spell.key) || godSpellLearned(player, spell.key)) {
        return;
    }
    const casts = mageArenaOf(player).casts;
    casts[spell.key] = (casts[spell.key] ?? 0) + 1;
    if (casts[spell.key] === CASTS_TO_LEARN) {
        const name = SPELL_NAME[spell.key];
        player.sendMessage(`You can now cast ${name} outside the Arena.`);
        void dialogue(
            [player],
            [text => `Congratulations. Your ability to summon a ${name} has improved. You may now use this spell outside of the Arena.`],
        );
    }
});

const MAGES: Record<string, { god: string; staff: string; cape: string }> = {
    'rs:battle_mage_zamorak': { god: 'Zamorak', staff: 'rs:zamorak_staff', cape: 'rs:zamorak_cape' },
    'rs:battle_mage_saradomin': { god: 'Saradomin', staff: 'rs:saradomin_staff', cape: 'rs:saradomin_cape' },
    'rs:battle_mage_guthix': { god: 'Guthix', staff: 'rs:guthix_staff', cape: 'rs:guthix_cape' },
};

const isBattleMage = (npc: Npc): boolean => npc.key in MAGES;

/**
 * Within the arena, the battle mages are not fought before Kolodion is beaten.
 */
setAttackRule('battle-mages', (player, target) =>
    isNpc(target) && isBattleMage(target) && inMageArena(player.position) && arenaStageOf(player) < ArenaStage.Complete
        ? 'You are not ready to fight the battle mages.'
        : undefined,
);

/**
 * They set upon those who have beaten him, and no one else (the hunt's `%magearena > 5`).
 */
setHuntRule('battle-mages', (npc, player) => !isBattleMage(npc) || arenaStageOf(player) >= ArenaStage.Complete);

const wears = (player: Player, key: string): boolean => player.equipment.items.some(item => item?.itemId === findItem(key)?.gameId);

// When each battle mage last attacked: one starting a fight afresh calls on its god
const lastAttack = new WeakMap<Npc, number>();
const FRESH_FIGHT_TICKS = 8;

/**
 * A battle mage hails a follower of its own god in that god's cape and staff one turn in ten instead of casting,
 * and calls on its god as it starts a fight. 2004scape hails only a player the mage did not set upon itself; who
 * started the fight is not tracked here, so any such follower is hailed.
 */
const battleMageTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    const mage = MAGES[npc.key];
    if (!mage || !isPlayer(target)) {
        return;
    }
    const now = npc.tickQueue.currentTick;
    const fresh = now - (lastAttack.get(npc) ?? Number.NEGATIVE_INFINITY) > FRESH_FIGHT_TICKS;
    lastAttack.set(npc, now);
    if (wears(target, mage.staff) && wears(target, mage.cape) && Math.floor(random() * 10) === 0) {
        replace(() => npc.say(`Hail ${mage.god}!`));
        return;
    }
    if (fresh) {
        npc.say(`Feel the wrath of ${mage.god}.`);
    }
};

/**
 * `::magearena <stage> [casts]`: sets the player's stage (0 not started, 1-5 the duel's forms, 6 Kolodion beaten,
 * 7 prayed at a statue, 8 the staff given) and, if given, the casts of every god spell (99 learns them).
 */
const setProgress: commandActionHandler = ({ player, args }) => {
    const stage = Number(args.stage);
    if (!Number.isInteger(stage) || stage < ArenaStage.NotStarted || stage > ArenaStage.StaffGiven) {
        player.sendMessage('Usage: ::magearena <stage 0-8> [casts]');
        return;
    }
    const save = mageArenaOf(player);
    save.stage = stage;
    if (args.casts !== undefined && args.casts !== '') {
        const casts = Math.max(0, Math.min(CASTS_TO_LEARN, Number(args.casts)));
        for (const spell of GOD_SPELLS) {
            save.casts[spell] = casts;
        }
    }
    player.sendMessage(`Mage Arena: stage ${save.stage}, casts ${JSON.stringify(save.casts)}.`);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:mage_arena_training',
    hooks: [
        { type: 'npc_attack', npcs: Object.keys(MAGES), handler: battleMageTurn },
        {
            type: 'player_command',
            commands: ['magearena'],
            args: [
                { name: 'stage', type: 'number' },
                { name: 'casts', type: 'string', defaultValue: '' },
            ],
            handler: setProgress,
        },
    ],
};

export default plugin;
