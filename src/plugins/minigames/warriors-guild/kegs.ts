import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { setEquipRule, setUnequipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import type { Area } from '@engine/world/map/area';
import { dealDamage } from '@plugins/combat/core/hits';
import { onTheirTurn } from '@plugins/objects/doors/walk-through-door';
import { earnKegTokens } from './tokens';

/**
 * Jimmy's challenge: up to five kegs, one on top of the other, on the player's head. "You will receive 2 tokens for every barrel
 * successfully picked up", and they are gone when the player leaves the room (RuneScape wiki, 20 May 2007). The movements, the sounds and
 * the kegs that fall are the 435 cache's, by Jagex's names.
 *
 * UNVERIFIED (WG-37, WG-O7): no recording and no film on this disk shows it. That it takes 5 percent of energy every five ticks, how
 * likely they fall, and the words are 2009scape's; that they do up to 4 damage the OSRS wiki's. That no experience comes of it is the
 * wiki's of 2007, which names it for every other game and not for this. A film of 2006-07 of the room would settle them.
 */
const KEGS: Record<number, number> = { 15669: 2253, 15670: 2254, 15671: 2255, 15672: 2256, 15673: 2252 };
export const KEG_OBJECTS = Object.keys(KEGS).map(id => `rs:object/${id}`);
/** Worn on the head, by how many there are. */
const ON_HEAD = ['rs:one_barrel', 'rs:two_barrels', 'rs:three_barrels', 'rs:four_barrels', 'rs:five_barrels'];
/** What falls, by how many there were: Jagex's barrel1_fall_spotanim to barrel5_fall_spotanim. */
const FALLING = [688, 687, 686, 685, 684];

export const STORE_ROOM: Area = { x: 2861, y: 3536, w: 16, h: 8, level: 1 };

const Seq = { PICKS_UP: 4180, FALLS: 4188 };
const BALANCES = scriptedStance(4179, 4178);
const PICKED_UP_AFTER = 3;
const TOKENS = 2;

const EVERY = 5;
/** In percent of energy. */
const TIRES = 5;
const A_KEG_WEIGHS = 5;
const HURTS: [number, number] = [1, 4];
const DROPS = ['rs:sound/warguild_drop_barrels', 'rs:sound/warguild_drop_barrels_1', 'rs:sound/warguild_drop_barrels_2'];

/** The kegs each player has on their head, by the objects they were. */
const heads = new WeakMap<Player, number[]>();
export const kegsOf = (player: Player): number => heads.get(player)?.length ?? 0;

/** How likely they are to stay up, of a hundred. */
export const steadiness = (energy: number, kegs: number): number => energy - A_KEG_WEIGHS * kegs;

const TOO_BUSY = ["You're too busy balancing barrels to do that!"];
setEquipRule('warriors-guild-kegs', player => (kegsOf(player) > 0 ? TOO_BUSY : undefined));
setUnequipRule('warriors-guild-kegs', player => (kegsOf(player) > 0 ? TOO_BUSY : undefined));

const wears = (player: Player, headgear: string | null): void => {
    player.equipment.set(equipmentIndex('head'), headgear ? { itemId: gameId(headgear), amount: 1 } : null);
    player.equipmentChanged();
};

/** They are off the player's head, and stand in the room again. */
const clear = (player: Player): void => {
    heads.get(player)?.forEach(keg => setVarbit(player, KEGS[keg], 0));
    heads.delete(player);
    player.overrideStance(null);
    wears(player, null);
};

const jimmySays = (player: Player, words: string): void =>
    activeWorld
        .findNpcsByKey('rs:jimmy', player.instance.instanceId)
        .find(npc => npc.exists)
        ?.say(words);

const fall = (player: Player): void => {
    const kegs = kegsOf(player);
    clear(player);
    player.forceChat('Ouch!');
    player.sendMessage('Some of the barrels hit you on their way to the floor.');
    player.playAnimation(Seq.FALLS);
    player.playGraphics({ id: FALLING[kegs - 1], height: 0, delay: 0 });
    // UNVERIFIED (WG-37): which of the three is heard when. A film with sound would settle it
    player.playSound(DROPS[randomBetween(0, DROPS.length - 1)]);
    dealDamage(player, { damage: randomBetween(...HURTS) });
    if (kegs === ON_HEAD.length) {
        jimmySays(player, `Wow! That'sh bery impr....imp...impresh.... good ${player.displayName}! Equalsh my record!`);
    }
};

/** For as long as they are up the player tires, and the more tired and the more kegs, the sooner they come down. */
const balance = async (player: Player): Promise<void> => {
    for (;;) {
        await activeWorld.ticks(EVERY);
        if (player.hasLeft || kegsOf(player) === 0) {
            return;
        }
        player.drainRunEnergy(TIRES * 100);
        if (random() * 100 > steadiness(Math.floor(player.runEnergy / 100), kegsOf(player))) {
            fall(player);
            return;
        }
    }
};

const NEEDS_HANDS_FREE = 'To balance kegs you will need your head and hands free!';
const wearsAnything = (player: Player): boolean =>
    (['main_hand', 'off_hand', 'hands'] as const).some(slot => player.getEquippedItem(slot)) ||
    (kegsOf(player) === 0 && player.getEquippedItem('head') !== null);

export const pickUpKeg: objectInteractionActionHandler = async ({ player, object }) => {
    if (heads.get(player)?.includes(object.objectId)) {
        return;
    }
    if (player.runEnergy < TIRES * 100) {
        await dialogue([player], [text => `You're too exhausted to continue. Take a break.`]);
        return;
    }
    if (wearsAnything(player)) {
        await dialogue([player], [text => NEEDS_HANDS_FREE]);
        return;
    }
    await onTheirTurn(player);
    player.playAnimation(Seq.PICKS_UP);
    player.playSound('rs:sound/warguild_take_barrel');
    player.playSound('rs:sound/warguild_take_barrel_grunt');
    player.sendMessage('You pick up the keg and balance it on your head carefully.');
    const before = kegsOf(player);
    await player.delayManager.scriptDelay(PICKED_UP_AFTER - 1);
    if (kegsOf(player) !== before) {
        // Those up already came down meanwhile
        return;
    }
    if (wearsAnything(player)) {
        // Put on while the first was lifted: the keg would take its place on the head, and it would be gone
        await dialogue([player], [text => NEEDS_HANDS_FREE]);
        return;
    }
    const kegs = [...(heads.get(player) ?? []), object.objectId];
    heads.set(player, kegs);
    setVarbit(player, KEGS[object.objectId], 1);
    player.overrideStance(BALANCES);
    wears(player, ON_HEAD[kegs.length - 1]);
    earnKegTokens(player, TOKENS);
    jimmySays(
        player,
        kegs.length > 3
            ? `No one's stronger than me, 'speshly not ${player.displayName}!`
            : `Ya got no chance o' beatin' me ${player.displayName}!`,
    );
    if (before === 0) {
        void balance(player);
    }
};

export const leavesStoreRoom: areaLeaveActionHandler = ({ player }) => {
    if (kegsOf(player) > 0) {
        clear(player);
    }
};
/** They are the guild's: whoever dies under them neither keeps nor drops them. */
export const diesUnderKegs: playerDeathRulesActionHandler = ({ player }) => {
    if (kegsOf(player) > 0) {
        clear(player);
    }
};
/** Whoever left the world with them on their head comes back without. */
export const logsInBalancing: playerInitActionHandler = ({ player }) => {
    const worn = player.getEquippedItem('head');
    if (worn && ON_HEAD.some(keg => gameId(keg) === worn.itemId)) {
        wears(player, null);
    }
    Object.values(KEGS).forEach(varbit => setVarbit(player, varbit, 0));
};
