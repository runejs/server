import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import type { CombatModifierAction } from '@engine/action/pipe/combat-modifier.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { ALL_SHAMANS, Stage, count, countOf, isDone, reaches, stageOf } from './stages';
import { goesFor, talksWith } from './talk';
import { Crystal, MAGIC_POTION, NIGHTSHADE, OGRE_POTION, gives, holds, swaps } from './things';

/** The shamans' enclave: its guard, who burns at a nightshade, the six whom no weapon hurts, and their rock. enclave_guard.rs2 and ogre_shaman.rs2. */
export const ENCLAVE_GUARD = 'rs:enclave_guard';
export const SHAMAN = 'rs:ogre_shaman';
const GUARD_WITHIN = 12;
const INSIDE = new Position(2588, 9410, 0);

const runsPast = async (player: Player): Promise<void> => {
    if (await waitsThere(player, 2)) {
        player.teleport(INSIDE.copy());
    }
};
export const triesEntrance = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const guard = npcNear(player, ENCLAVE_GUARD, GUARD_WITHIN);
    if (guard) {
        await talksWith(player, guard, atItsEnd => [npc => [Mood.angry, `No you don't!`], atItsEnd(() => goesFor(guard, player))]);
    }
};

const GOES_IN = `I want to go in there.`;
const RIDS = `I want to rid the world of ogres.`;
export const talkToEnclaveGuard = ({ player, npc }: NpcInteractionAction): Promise<void> =>
    talksWith(player, npc, atItsEnd => {
        if (stageOf(player) < Stage.hasSkavidCrystal) {
            return [npc => [Mood.bored, `Stop bothering me, minion!`]];
        }
        const goesIn: DialogueTree = isDone(player)
            ? [
                  atItsEnd(async () => {
                      player.sendMessage('The guard looks at you suspiciously...');
                      player.sendMessage('You run past while the guard is thinking...');
                      await runsPast(player);
                  }),
              ]
            : [
                  player => [Mood.neutral, GOES_IN],
                  npc => [Mood.angry, `Oh you do, do you?\nHow about 'no'?`],
                  atItsEnd(() => goesFor(npc, player)),
              ];
        return [
            npc => [Mood.quiz, `What do you want?`],
            options => [
                GOES_IN,
                goesIn,
                RIDS,
                [player => [Mood.angry, RIDS], npc => [Mood.angry, `You dare mock me, creature!`], atItsEnd(() => goesFor(npc, player))],
            ],
        ];
    });
export const nightshadeOnGuard = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (stageOf(player) < Stage.hasSkavidCrystal) {
        await dialogue([player], [player => [Mood.neutral, `I think I had better deal with those skavids first...`]]);
        return;
    }
    if (!swaps(player, NIGHTSHADE)) {
        return;
    }
    reaches(player, Stage.fedNightshade);
    await talksWith(player, npc, atItsEnd => [
        npc => [Mood.shock, `What is this!!!\nArrrrgh! I cannot stand this plant!\nAhhh, it burns! It burns!!!`],
        atItsEnd(async () => {
            player.sendMessage(`You run past the guard while he's busy.`);
            await runsPast(player);
        }),
    ]);
};
export const gateIsLocked = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('The gate is locked tight.');
    player.sendMessage(`You'll have to find another way out.`);
};

// --- The shamans ---

const isTold = (player: Player): void => {
    player.sendMessage('A magic blast comes from the shaman.');
    player.sendMessage('You are badly injured by the blast.');
};
export const talkToShaman = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    isTold(player);
    await talksWith(player, npc, () => [npc => [Mood.angry, `Grr! How dare you talk to us.\nWe will destroy you!`]]);
    // On the script's ordinary queue, as the bite of a rock cake
    if (player.inWorld) {
        dealDamage(player, { damage: 20, atOnce: true });
    }
};
/** Whatever strikes them does nothing, and comes back upon who struck. */
export const weaponsDoNothing = ({ defender, multipliers }: CombatModifierAction): void => {
    if (isNpc(defender) && defender.key === SHAMAN) {
        multipliers.push(0);
    }
};
export const blowComesBack = ({ hit, source, target }: CombatHitAction): void => {
    if (!isNpc(target) || target.key !== SHAMAN) {
        return;
    }
    // A ring of recoil's return and poison come by no roll, which is all that weaponsDoNothing sees
    setHitpoints(target, maxHitpointsOf(target));
    target.say('You fool! Your primitive weapons are no match for our superior magics!');
    // Nobody is named for what a ring returns: it is for whom he fights, as in Lost City
    const striker = source ?? (hit.recoil ? combatStateOf(target).target : null);
    if (striker && isPlayer(striker)) {
        isTold(striker);
        dealDamage(striker, { damage: 30, atOnce: true });
    }
};

const LEVEL_TO_THROW = 14;
/** smokepuff, about the shaman's head. */
const SMOKE = { id: 86, height: 124 };
const COUNTED = [
    `That's one destroyed...`,
    `That's the second one gone...`,
    `That's the next one dealt with...`,
    `There goes another one...`,
    `Thats five, only one more left now...`,
];
const lastOneFalls = (player: Player): void => {
    player.sendMessage('You hear a scream...');
    player.sendMessage('The shaman dissolves before your eyes!');
    player.sendMessage('A crystal drops from the hand of the dissappearing ogre!');
    player.sendMessage('You snatch it up quickly.');
    swaps(player, MAGIC_POTION, 'rs:vial', Crystal.shaman);
};
export const potionOnShaman = async ({ player, npc, item: { itemId } }: ItemOnNpcAction): Promise<void> => {
    if (itemId === gameId(OGRE_POTION)) {
        player.sendMessage('There is a small flash...');
        player.sendMessage('...but the potion was ineffective.');
        await dialogue([player], [player => [Mood.shock, `Oh no! I better go back to the wizards about this!`]]);
        return;
    }
    if (itemId !== gameId(MAGIC_POTION) || !npc.exists) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (player.skills.getLevel('magic') < LEVEL_TO_THROW) {
        player.sendMessage(`You need a Magic level of ${LEVEL_TO_THROW} or over to use this potion.`);
        return;
    }
    player.sendMessage('There is a bright flash!');
    player.sendMessage('The ogre dissolves into spirit form.');
    npc.instance.playGraphic(npc.position.copy(), SMOKE.id, SMOKE.height);
    player.playSound('rs:sound/smokepuff');
    // He is back after his own time, as one who has died is
    npc.kill();
    const gone = countOf(player, 'shamans') + 1;
    if (gone > ALL_SHAMANS) {
        return;
    }
    // Counted at once: whoever leaves in the next two ticks has killed him all the same
    count(player, 'shamans', gone);
    if (gone === ALL_SHAMANS) {
        lastOneFalls(player);
        return;
    }
    if (await waitsThere(player, 1)) {
        await dialogue([player], [player => [Mood.happy, COUNTED[gone - 1]]]);
    }
};
const areShamansGone = (player: Player): boolean => countOf(player, 'shamans') >= ALL_SHAMANS && !isDone(player);

/** The robe that lies on the bones has the third crystal, for who has lost it. */
export const searchesRobe = ({ player }: ItemInteractionAction): void => {
    player.sendMessage('You search the robe.');
    if (holds(player, Crystal.shaman) || !areShamansGone(player)) {
        player.sendMessage('You find nothing.');
        return;
    }
    if (player.bank.has(Crystal.shaman)) {
        player.forceChat('I already have this in my bank.');
        return;
    }
    player.sendMessage('You find a crystal wrapped in the folds of the material.');
    gives(player, Crystal.shaman);
};

// --- The Rock of Dalgroth ---

const LEVEL_TO_MINE = 40;
const WORKS_FOR = 3;
export const looksAtRock = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You examine the rock for ores...');
    if (await waitsThere(player, WORKS_FOR)) {
        player.sendMessage('The rock contains a crystal!');
    }
};
const thinks = (player: Player, line: string): Promise<boolean> => dialogue([player], [player => [Mood.confused, line]]);
export const minesRock = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!areShamansGone(player)) {
        await thinks(player, `I can't touch it...\nPerhaps it is linked with the shamans in some strange way?`);
        return;
    }
    if (holds(player, Crystal.rock)) {
        await thinks(player, `I already have this crystal.\nThere is no benefit to getting another.`);
        return;
    }
    if (player.bank.has(Crystal.rock)) {
        await thinks(player, `I already have this crystal in the bank.`);
        return;
    }
    if (player.skills.getLevel('mining') < LEVEL_TO_MINE) {
        player.sendMessage(`You need at least level ${LEVEL_TO_MINE} Mining to mine this rock.`);
        return;
    }
    const pickaxe = bestPickaxe(player);
    if (!pickaxe) {
        player.sendMessage('You do not have a pickaxe that you can use with your current Mining level.');
        return;
    }
    player.playAnimation(pickaxe.animation);
    player.sendMessage('You swing your pick at the rock...');
    if (await waitsThere(player, WORKS_FOR)) {
        player.sendMessage('A crack appears in the rock and you prise a crystal out.');
        gives(player, Crystal.rock);
    }
};
