import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { NpcAttackConfig } from '@engine/config/npc-config';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { setNpcAttackRule } from '@plugins/combat/core/npc-attacks';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { fireProjectile, flightCycles, flightDistance, flightTicks } from '@plugins/combat/core/projectiles';
import { npcRangedRoll, resolveSwing } from '@plugins/combat/core/rolls';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { protectsFrom } from '@plugins/combat/prayer/prayers';
import { tilesApart } from '@plugins/quests/fight-arena/stages';
import { comesFor, foeOf, isFoeOf, staysOn, vanishes } from '@plugins/quests/own-foe';

/**
 * What lives in the cave under the lighthouse: a young dagannoth, and then its mother, who takes harm from one thing at a time and shows which by
 * her colour. horror_dagannoth.rs2 and horror_lighthousekeeper.rs2.
 */
const NOT_YOURS = "It's not after you...";
const STAYS = 1000;
/** Each comes up out of the water in these forms, the last of which fights. */
const YOUNG = ['rs:dagannoth:1344', 'rs:dagannoth:1345', 'rs:dagannoth:1346', 'rs:dagannoth:1347'];
export const MOTHER_RISES = ['rs:dagannoth_mother', 'rs:dagannoth_mother:1349', 'rs:dagannoth_mother:1350', 'rs:dagannoth_mother:1351'];
export const YOUNG_ONE = YOUNG[YOUNG.length - 1];

interface Colour {
    /** What it takes harm from: spells of an element, or the one way of fighting. */
    harmedBy: { spells: string } | 'melee' | 'ranged';
    named: string;
    cry: string;
}
/** In the order she takes them on, which tip.it has too (28 September 2006). */
const COLOURS: Record<string, Colour> = {
    'rs:dagannoth_mother:1351': { harmedBy: { spells: 'wind' }, named: 'white', cry: 'Tktktktktktkt' },
    'rs:dagannoth_mother:1352': { harmedBy: { spells: 'water' }, named: 'blue', cry: 'Krrrrrrk' },
    'rs:dagannoth_mother:1356': { harmedBy: 'melee', named: 'orange', cry: 'Chkhkhkhkhk' },
    'rs:dagannoth_mother:1354': { harmedBy: { spells: 'earth' }, named: 'brown', cry: 'Krrrrrrssssssss' },
    'rs:dagannoth_mother:1353': { harmedBy: { spells: 'fire' }, named: 'red', cry: 'Sssssrrrkkkkk' },
    'rs:dagannoth_mother:1355': { harmedBy: 'ranged', named: 'green', cry: 'Krkrkrkrkrkrkrkr' },
};
export const MOTHER = Object.keys(COLOURS);
const ANY_OF_THEM = [...YOUNG, ...MOTHER_RISES, ...MOTHER];
export const afterColour = (key: string): string => MOTHER[(MOTHER.indexOf(key) + 1) % MOTHER.length];
const CHANGES_EVERY = 30;
/** Further from the player than this as she would change, she is gone. */
const LETS_GO_AT = 17;
const HEARD_FROM = 10;
const TURNS: CameraSpeed = { base: 50, scale: 10 };

/** Whether a blow of the player's does her any harm in the colour she is. */
export const harms = (key: string, by: { combatType: string; spell?: string }): boolean => {
    const { harmedBy } = COLOURS[key];
    return typeof harmedBy === 'string'
        ? by.combatType === harmedBy
        : by.spell !== undefined && new RegExp(`^rs:${harmedBy.spells}_(?:strike|bolt|blast|wave)$`).test(by.spell);
};

/**
 * All else than what her colour asks for strikes for nothing, and the right spell does all it can.
 *
 * UNVERIFIED (HD-16): the second, which is Lost City 289's. A film of 2006 of some twenty spells at her would settle it.
 */
export const harmsByColour: combatModifierActionHandler = action => {
    const { defender, combatType, spell } = action;
    if (!isNpc(defender) || !(defender.key in COLOURS)) {
        return;
    }
    if (!harms(defender.key, { combatType, spell })) {
        action.multipliers.push(0);
    } else if (combatType === 'magic') {
        action.isFullHit = true;
    }
};

/** Whether she comes near to strike by hand or stays far and throws: one or the other till she changes, or finds a prayer against it. */
const isNear = new WeakMap<Npc, boolean>();
const styleOf = (npc: Npc): 'melee' | 'ranged' => (isNear.get(npc) ? 'melee' : 'ranged');
const isMother = (npc: Npc): boolean => npc.key in COLOURS;
setNpcAttackRule('dagannoth-mother', (npc, _target, attack) => !isMother(npc) || attack.type === styleOf(npc));

/**
 * Two of her spines at once, by one roll for both.
 *
 * UNVERIFIED (HD-18): that they look the same in every colour. The cache has others, made for her colours (graphics 295 to 300). Lost City 289 throws 294
 * always, and keeps a packet of a 294 that starts twice as high as any recorded from the small ones, so most likely hers; it names neither the
 * thrower nor her colour. A film of her throwing in any colour but white would settle it.
 */
const throwsSpines = async (npc: Npc, target: Player, attack: NpcAttackConfig): Promise<void> => {
    const { projectile, maxHit = 0, animation, sound, soundRadius } = attack;
    if (!projectile?.profile || projectile.travel === undefined || animation === undefined) {
        return;
    }
    npc.playAnimation(animation);
    if (sound !== undefined && soundRadius !== undefined) {
        activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, soundRadius, soundRadius);
    }
    const distance = flightDistance(npc, target);
    const landing = flightCycles(projectile.profile, distance);
    fireProjectile(npc, target, projectile.travel, distance, projectile.profile);
    // UNVERIFIED (HD-7): that armour's defence against arrows is what they meet; the 289 asks itself. A film would not show it, Jagex's word would
    const hit = await resolveSwing(npc, target, { ...npcRangedRoll(npc), maxHit }, 'ranged', flightTicks(landing));
    const second = hit.accurate ? randomBetween(0, maxHit) : 0;
    queueHit(target, hit);
    queueHit(target, { ...hit, damage: second, kind: second > 0 ? 'hit' : 'miss' });
    showBlock(target, landing);
};

/** Against a prayer she turns to the other way, and loses the tick: whoever changes prayer every tick is never struck, in Old School too. */
export const motherAttacks: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target)) {
        return;
    }
    const style = styleOf(npc);
    if (protectsFrom(target, style)) {
        replace(() => void isNear.set(npc, style === 'ranged'), { speed: 1 });
        return;
    }
    if (style === 'ranged') {
        const spines = npcDetailsOf(npc)?.combat?.attacks?.find(({ type }) => type === 'ranged');
        if (spines) {
            replace(() => throwsSpines(npc, target, spines));
        }
    }
};

const isStillHere = (npc: Npc, player: Player): boolean =>
    npc.exists && !isDying(npc) && isFoeOf(npc, player) && activeWorld.playerOnline(player);
const CHITTERS = 'rs:sound/dagganoth_chitters';
const heardAround = (npc: Npc, sound: string): void =>
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, HEARD_FROM, HEARD_FROM);

const changesColour = async (mother: Npc, player: Player): Promise<void> => {
    for (;;) {
        await schedule(CHANGES_EVERY);
        if (!isStillHere(mother, player)) {
            return;
        }
        if (tilesApart(player.position, mother.position) > LETS_GO_AT) {
            goesFrom(player);
            return;
        }
        setPhase(mother, afterColour(mother.key));
        staysOn(mother, STAYS);
        isNear.set(mother, randomBetween(0, 1) === 0);
        const { cry, named } = COLOURS[mother.key];
        mother.say(cry);
        player.sendMessage(`The Dagannoth changes to ${named}...`);
        heardAround(mother, 'rs:sound/dagganoth_changes');
        if (combatStateOf(mother).target !== player) {
            turnOn(mother, player, { leash: LETS_GO_AT });
        }
    }
};

/** Whatever has come for the player, gone again, as they leave the cave or the lighthouse. */
export const goesFrom = (player: Player): void => {
    for (let foe = foeOf(player, ANY_OF_THEM); foe; foe = foeOf(player, ANY_OF_THEM)) {
        vanishes(foe);
    }
};

export const isInCave = ({ x, y, level }: Position): boolean => level === 0 && x >= 2496 && x <= 2559 && y >= 4608 && y <= 4671;

/** Out of the water in four steps, two ticks each, with the player's eye on it; and it is upon them. */
const rises = async (
    player: Player,
    forms: string[],
    {
        from,
        eye,
        looksAt,
        near,
        chitters,
    }: {
        from: Position;
        eye?: Position;
        looksAt: (step: number) => { x: number; y: number; height: number };
        near: () => Position | null;
        chitters: (foe: Npc) => void;
    },
): Promise<Npc | undefined> => {
    const looks = (step: number): void => {
        if (isInCave(player.position)) {
            player.camera.lookAt(looksAt(step), TURNS);
        }
    };
    const coming = comesFor(player, forms[0], {
        refusal: NOT_YOURS,
        stays: STAYS,
        at: from,
        face: 'EAST',
        wait: 1,
        isWanted: () => isInCave(player.position),
        hasArrow: true,
    });
    if (eye) {
        player.camera.moveTo({ x: eye.x, y: eye.y, height: 500 }, TURNS);
    }
    try {
        const foe = await coming;
        if (!foe) {
            return undefined;
        }
        chitters(foe);
        looks(0);
        for (let step = 1; step < forms.length; step++) {
            await schedule(2);
            if (!isStillHere(foe, player)) {
                return undefined;
            }
            foe.changeType(forms[step]);
            foe.teleport(new Position(from.x + step, from.y, from.level));
            looks(step);
        }
        const tile = isInCave(player.position) ? near() : null;
        if (tile) {
            foe.teleport(tile);
        }
        return foe;
    } finally {
        // Also for whoever has climbed out meanwhile: the ladder leads to the same part of the map, which would leave the eye where it was
        if (activeWorld.playerOnline(player)) {
            player.camera.reset();
        }
    }
};

/** Where the young one comes up. UNVERIFIED (HD-6): "need more data", says the 289, of whose two strips by the water one never comes, by a slip. */
const youngComesUpAt = (): Position => new Position(2506 + randomBetween(0, 2), 4640 + randomBetween(0, 7), 0);
export const youngOneComes = async (player: Player): Promise<void> => {
    const about = foeOf(player, YOUNG);
    if (about) {
        turnOn(about, player, { leash: LETS_GO_AT });
        return;
    }
    const from = youngComesUpAt();
    const young = await rises(player, YOUNG, {
        from,
        looksAt: step => ({ x: from.x + step, y: from.y, height: 10 }),
        near: () => freeTileAround(player, player.position, 2, 5),
        // To the player alone, wherever they stand; the mother's is heard in the cave
        chitters: () => player.playSound(CHITTERS),
    });
    if (young) {
        turnOn(young, player, { leash: LETS_GO_AT });
    }
};

const MOTHER_AT = new Position(2506, 4642, 0);
const MOTHERS_GROUND = new Position(2520, 4646, 0);
export const motherComes = async (player: Player): Promise<void> => {
    const about = foeOf(player, [...MOTHER_RISES, ...MOTHER]);
    if (about) {
        turnOn(about, player, { leash: LETS_GO_AT });
        return;
    }
    const mother = await rises(player, MOTHER_RISES, {
        from: MOTHER_AT,
        eye: new Position(2514, 4645, 0),
        looksAt: () => ({ x: 2509, y: 4644, height: 100 }),
        near: () => freeTileAround(player, MOTHERS_GROUND, 0, 8),
        chitters: mother => heardAround(mother, CHITTERS),
    });
    if (mother) {
        isNear.set(mother, false);
        turnOn(mother, player, { leash: LETS_GO_AT });
        void changesColour(mother, player);
    }
};
