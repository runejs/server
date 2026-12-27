import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { itemName } from '@engine/action/unhandled';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { setDropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import * as cooking from '../../../../data/config/cooking.json';
import * as fishing from '../../../../data/config/fishing.json';
import { chasesOff, hasFollower, isTheirs, savedFollower, takesUp } from '../followers/followers';
import { CAT_NPCS, kindOfItem, kindOfNpc } from './kinds';
import { ATTENTION, beginsAnew, comesOut, isLost, lifeOf } from './life';
import { chases } from './vermin';

/**
 * Cats that belong to players: let out of the pack and taken up again, fed, stroked, played with, set on rats and chased off. Jagex's Pet Guide
 * (article 2580, 2 November 2006), a film of 3 December 2006 for the menu and the milk (1vY_uGOq6qM), Lost City 377's pet.rs2, and for the
 * ticks, movements and sounds OSRS recordings 3213, 3216 and 3219.
 *
 * UNVERIFIED (GC-19, GC-27): "You already have a follower." and "This is not your cat.", which are Lost City's, from later sources; and what
 * is said of a full pack, which is its own guess. A film of two players' cats would settle them.
 */
const Seq = { REACHES_DOWN: 827, ROLLS_OVER: 318 };
const Sound = { LEAVES: 'rs:sound/kittens_mew', PURR: 'rs:sound/purr', PUT_DOWN: 'rs:sound/put_down' };
const NOT_THEIRS = 'This is not your cat.';

const answers = (player: Player, npc: Npc, refusal = NOT_THEIRS): boolean => {
    if (isTheirs(player, npc)) {
        return true;
    }
    player.sendMessage(refusal);
    return false;
};
const says = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player], tree);

/** Any fish, raw or cooked, but the sardine with doogle leaves (2580). */
const COOKED = (cooking as unknown as { items: Record<string, { cooked?: string }> }).items;
const FISH = new Set(
    Object.keys((fishing as unknown as { fish: Record<string, unknown> }).fish).flatMap(raw => [
        raw,
        ...(COOKED[raw]?.cooked ? [COOKED[raw].cooked!] : []),
    ]),
);
const MILK = 'rs:bucket_of_milk';
const BUCKET = 'rs:bucket';
const BALL_OF_WOOL = 'rs:ball_of_wool';
const WOOL = 'rs:wool';

setDropRule('cats', (player, item, slot) => {
    const kind = kindOfItem(item.itemId);
    if (!kind) {
        return false;
    }
    if (hasFollower(player)) {
        player.sendMessage('You already have a follower.');
        return true;
    }
    player.inventory.remove(slot);
    player.playSound(Sound.PUT_DOWN);
    void comesOut(player, kind.npc, 'Miaow!');
    return true;
});

const pickUp: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!answers(player, npc, "That isn't yours to take.")) {
        return;
    }
    const { item } = kindOfNpc(npc.key)!;
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to pick up your cat.");
        return;
    }
    await takesUp(player, npc, item);
};

const talkTo: npcInteractionActionHandler = async ({ player, npc }) => {
    const { age } = kindOfNpc(npc.key)!;
    if (!answers(player, npc)) {
        return;
    }
    await dialogue(
        [player, { npc, key: 'cat', minds: 'no' }],
        [
            player => [Mood.neutral, `Hey ${age === 'kitten' ? 'kitty' : 'puss'}! Any news?`],
            cat => [Mood.neutral, 'Purr.'],
            cat => [Mood.neutral, 'Meow!'],
        ],
    );
};

const stroke = async (player: Player, npc: Npc): Promise<void> => {
    const life = lifeOf(player);
    life.lonely = life.lonely === ATTENTION.stroked ? ATTENTION.strokedAgain : ATTENTION.stroked;
    player.sendMessage('You softly stroke your cat.');
    player.playAnimation(Seq.REACHES_DOWN);
    npc.playAnimation(Seq.ROLLS_OVER);
    await player.delayManager.scriptDelay(2);
    npc.say('Purr...purr...');
    player.playSound(Sound.PURR);
    await says(player, [player => [Mood.happy, 'That cat sure loves to be stroked.']]);
};

const shoo = async (player: Player, npc: Npc): Promise<void> => {
    let isSure: boolean | undefined;
    await says(player, [
        options =>
            titled('Are you sure you want to shoo away the cat?', [
                'Yes I am.',
                [execute(() => (isSure = true))],
                "No I'm not.",
                [execute(() => (isSure = false))],
            ]),
    ]);
    if (isSure === false) {
        player.sendMessage('You choose not to shoo away the cat.');
    }
    if (!isSure || !isTheirs(player, npc)) {
        return;
    }
    player.forceChat('Shoo cat!');
    // Its cry, the line and the sound in one tick, the one after the box has closed (OSRS 3219, t24008)
    await player.delayManager.scriptDelay(0);
    if (!isTheirs(player, npc)) {
        return;
    }
    npc.say('Meeeooow!');
    player.playSound(Sound.LEAVES);
    player.sendMessage('The cat has run away.');
    beginsAnew(player);
    await chasesOff(player);
};

const interactWith: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!answers(player, npc)) {
        return;
    }
    const kind = kindOfNpc(npc.key)!;
    let act: ((player: Player, npc: Npc) => Promise<void>) | undefined;
    await says(player, [
        options =>
            titled(`Interact with ${kind.age === 'kitten' ? 'kitten' : 'cat'}.`, [
                'Stroke.',
                [execute(() => (act = stroke))],
                'Chase-Vermin.',
                [execute(() => (act = (who, cat) => chases(who, cat, kind)))],
                'Shoo-away.',
                [execute(() => (act = shoo))],
            ]),
    ]);
    if (act && isTheirs(player, npc)) {
        await act(player, npc);
    }
};

const fed = async (player: Player, npc: Npc, food: string, line: string, cry: string, leaves?: string): Promise<void> => {
    player.playAnimation(Seq.REACHES_DOWN);
    await player.delayManager.scriptDelay(0);
    if (!isTheirs(player, npc) || player.removeFirstItem(gameId(food)) === -1) {
        return;
    }
    if (leaves) {
        player.giveItem(leaves);
    }
    lifeOf(player).hunger = 0;
    player.sendMessage(line);
    npc.say(cry);
    player.playSound(Sound.PURR);
};

/** Plain wool does as well, but does not last: "they will destroy it as it plays" (2580). */
const played = async (player: Player, npc: Npc, isBall: boolean): Promise<void> => {
    player.playAnimation(Seq.REACHES_DOWN);
    if (!isBall && player.removeFirstItem(gameId(WOOL)) === -1) {
        return;
    }
    lifeOf(player).lonely = ATTENTION.played;
    await activeWorld.ticks(1);
    npc.playAnimation(Seq.ROLLS_OVER);
    await activeWorld.ticks(1);
    npc.say('Purr!');
    player.playSound(Sound.PURR);
    await activeWorld.ticks(4);
    if (!player.hasLeft) {
        await says(player, [player => [Mood.happy, 'That kitten loves to play with that ball of wool. I think it is its favourite.']]);
    }
};

const usedOnCat: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    if (!answers(player, npc)) {
        return;
    }
    const key = findItem(item.itemId)?.key;
    if (key === MILK) {
        await fed(player, npc, MILK, 'The kitten laps up the milk.', 'Purpurr', BUCKET);
    } else if (key && FISH.has(key)) {
        await fed(player, npc, key, `The kitten gobbles up the ${itemName(item.itemId).toLowerCase()}.`, 'Purr!');
    } else if (key === BALL_OF_WOOL || key === WOOL) {
        await played(player, npc, key === BALL_OF_WOOL);
    } else {
        player.sendMessage('Nothing interesting happens.');
    }
};

/** It is there again when they are. */
const comesBack: playerInitActionHandler = ({ player }) => {
    const kind = kindOfNpc(savedFollower(player));
    if (kind) {
        void schedule(1).then(() => (player.hasLeft ? undefined : comesOut(player, kind.npc, 'Meeeew!')));
    }
};

/**
 * Whoever dies loses the cat at their heels (Lost City 377, death.rs2; the OSRS wiki of 2 May 2013), but not by a death that costs nothing: there one
 * beaten in a duel, or dead in Castle Wars, is sent on before it comes to the cat.
 *
 * UNVERIFIED (GC-43): that it is so of every other death that costs nothing, a random event's or a minigame's. A film of one would settle it.
 */
const diesWithCat: playerDeathRulesActionHandler = ({ player, rules }) => {
    if (rules.dropItems && kindOfNpc(savedFollower(player))) {
        isLost(player);
    }
};

export default {
    pluginId: 'rs:cats',
    hooks: [
        { type: 'npc_interaction', npcs: CAT_NPCS, options: 'pick-up', walkTo: true, handler: pickUp },
        { type: 'npc_interaction', npcs: CAT_NPCS, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkTo },
        { type: 'npc_interaction', npcs: CAT_NPCS, options: 'interact-with', walkTo: true, handler: interactWith },
        { type: 'item_on_npc', npcs: CAT_NPCS, walkTo: true, priority: -20, mayPass: true, handler: usedOnCat },
        { type: 'player_init', handler: comesBack },
        // After every other: they say whether the death costs anything
        { type: 'player_death_rules', priority: -100, handler: diesWithCat },
    ],
} as ContentPlugin;
