import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { hurt } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { Item, Stage, carries, gives, goesFrom, notes, notesOf, shareOf, stageOf } from './stages';

/** Kardia, her cat and her chest: kardia.rs2, with the three lines at her door that RuneScape's transcript has more. */

export const KARDIA = 'rs:kardia';
const SHE_IS_NEAR = 8;
const DOOR_LEAF = 1532;
const hasHerCat = (player: Player): boolean => notesOf(player).catIsHome === true;

export const opensWitchsDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const isInside = player.position.x < object.x;
    if (isInside || hasHerCat(player)) {
        player.sendMessage('You open the door...');
        await walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));
        player.sendMessage('The Witch is busy talking to the cat.');
        return;
    }
    player.sendMessage('You reach to open the door...');
    const kardia = npcNear(player, KARDIA, SHE_IS_NEAR);
    if (
        !kardia ||
        !(await dialogue([player, { npc: kardia, key: 'kardia' }], [kardia => [Mood.angry, `Get away... Far away from here!`]]))
    ) {
        return;
    }
    player.sendMessage('The witch raises her hands above her...');
    kardia.say('Ha ha... die mortal!');
    hurt(player, shareOf(player, 25) + 1);
};

const ROUND_THE_CORNER = new Position(2157, 4568, 1);
const PUTS_DOWN = 827;
const leavesCat = async (player: Player): Promise<void> => {
    player.sendMessage('... You place the cat by the door.');
    player.playAnimation(PUTS_DOWN);
    if (!(await waitsThere(player, 2)) || !takeOne(player, Item.cat)) {
        return;
    }
    // From here on it is hers, whatever becomes of who brought it
    notes(player, { catIsHome: true });
    // Both films, and RuneScape: "on"
    player.sendMessage('You knock on the door and hide around the corner...');
    if ((await walkUpTo(player, ROUND_THE_CORNER)) && (await waitsThere(player, 2))) {
        player.sendMessage('The Witch takes the cat inside.');
    }
};

export const knocks = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You knock on the door...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (carries(player, Item.cat) && !hasHerCat(player)) {
        await leavesCat(player);
        return;
    }
    player.sendMessage('There is no reply.');
    if (hasHerCat(player) && (await waitsThere(player, 2))) {
        player.sendMessage('Inside you can hear the witch talking to her cat.');
    }
};
export const showsCat = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (hasHerCat(player)) {
        await dialogue([player], [text => `The witch is busy playing with her other cat...`]);
        return;
    }
    await leavesCat(player);
};

export const looksThroughWindow: objectInteractionActionHandler = ({ player }) => {
    // RuneScape's transcript; Lost City does not ask
    if (hasHerCat(player)) {
        player.sendMessage('The witch is busy playing with her cat...');
        return;
    }
    player.sendMessage('Inside you see a witch, she appears to be looking for something.');
    npcNear(player, KARDIA, SHE_IS_NEAR)?.say('Here kitty, kitty!');
};

const PICKS_UP = 832;
export const picksUpCat: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) < Stage.metNiloof) {
        player.sendMessage("It's not very nice to squeeze a cat into a satchel.");
        player.sendMessage("...if you don't need to.");
        return;
    }
    if (carries(player, Item.cat)) {
        player.sendMessage("It's not very nice to squeeze a cat into a satchel.");
        player.sendMessage('... Two is just plain cruel!');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to hold that item.");
        return;
    }
    player.playSound('rs:sound/pick2');
    npc.kill(true);
    gives(player, Item.cat);
    if (await waitsThere(player, 0)) {
        player.playAnimation(PICKS_UP);
    }
};
export const letsCatGo: itemInteractionActionHandler = async ({ player, itemSlot }) => {
    player.removeItem(itemSlot);
    player.playAnimation(PUTS_DOWN);
    player.sendMessage('The cat runs off and hides.');
};

const CAT_SAYS: DialogueTree[] = [
    [
        cat => [Mood.neutral, `Sssss! Thou art brave to wander so far into the domain of Kardia, mine mistress!`],
        cat => [Mood.neutral, `But soon thou shalt become a soulless servant of Lord Iban, like all who come here.`],
        cat => [Mood.neutral, `Glad shall mine heart be when I see thee prostrate thineself before the altars of Zamorak the Mighty.`],
        player => [Mood.neutral, `No milk for you, puss!`],
    ],
    [cat => [Mood.neutral, `Zamorakus mortem tuum erit!`]],
    [cat => [Mood.neutral, `In nomine Zamoraki, ite!`]],
    [cat => [Mood.neutral, `In Zamorake fides meus.`]],
];
const CATSPEAK = ['rs:catspeak_amulet', 'rs:catspeak_amulet_e'];
/** UNVERIFIED (CB-126): what she says to who wears no catspeak amulet: a cat's "Meow!", as every other cat of 2006. The rest is RuneScape's transcript's. */
export const talkToWitchsCat: npcInteractionActionHandler = async ({ player, npc }) => {
    const understands = CATSPEAK.some(amulet => player.isItemEquipped(amulet));
    await dialogue(
        [player, { npc, key: 'cat' }],
        understands ? CAT_SAYS[randomBetween(0, CAT_SAYS.length - 1)] : [cat => [Mood.neutral, `Meow!`]],
    );
};

const CHEST_OPEN = 3273;
const OPENS_CHEST = 536;
export const opensWitchsChest = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, object } = action;
    player.playAnimation(OPENS_CHEST);
    player.playSound('rs:sound/chest_open');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    void showStage(player.instance, object, CHEST_OPEN, standsFor(20));
    await searchesWitchsChest(action);
};
export const searchesWitchsChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await dialogue([player], [text => `You search the chest...`])) || !(await waitsThere(player, 2))) {
        return;
    }
    if (stageOf(player) >= Stage.hasDoll) {
        await dialogue([player], [text => `... but the doll's gone.`, ...missesDoll(player)]);
        return;
    }
    if (!goesFrom(player, Stage.metNiloof, Stage.hasDoll)) {
        return;
    }
    [Item.doll, Item.history, 'rs:super_attack_3', 'rs:restore_potion_3'].forEach(thing => gives(player, thing));
    await dialogue([player], [text => `Inside you find a book, a wooden doll and two potions.`]);
};
const missesDoll = (player: Player): DialogueTree => {
    if (carries(player, Item.doll)) {
        return [player => [Mood.neutral, `This doll's giving me the creeps.\nI don't want another one!`]];
    }
    return player.bank.has(Item.doll)
        ? [player => [Mood.angry, `Oh great, I've left the doll of Iban in my bank. It's going to take me ages to fetch it back.`]]
        : [
              player => [Mood.angry, `Oh great, I've lost the doll of Iban.`],
              player => [Mood.neutral, `Now, who in this blasted cave might have found it for me?`],
          ];
};
