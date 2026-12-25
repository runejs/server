import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { DISGUISE, hasEscapeKit } from './recipes';
import { BRONZE_KEY, DISGUISED_PRINCE, LADY_KELI, PRINCE_ALI, Stage, setStage, stageOf } from './stages';

/**
 * Prince Ali in Keli's cell: 2004scape's prince_ali.rs2. With Keli tied up, the player hands him the key and the
 * disguise; he becomes the prince dressed as Keli (921), thanks the player with her face, and is gone, back in his
 * cell as an NPC comes back after dying.
 */

/** Lost City 377's npc_changetype(prince_ali_disguised, 100): how long he stays in disguise at most. */
const DISGUISED_FOR = 100;

/** Whose escape he is in the middle of, while he stands there in disguise. */
const escapes = new WeakMap<Npc, Player>();

const handOver = (player: Player, prince: Npc): void => {
    takeExactly(player, [BRONZE_KEY, 1], ...DISGUISE.map((item): [string, number] => [item, 1]));
    setStage(player, Stage.saved);
    prince.transformInto(DISGUISED_PRINCE);
    escapes.set(prince, player);
    // Himself again for the next rescuer, should this one leave his thanks unanswered, or leave the world: in disguise nobody can
    // talk to him
    void activeWorld.ticks(DISGUISED_FOR).then(() => {
        if (escapes.get(prince) === player) {
            escapes.delete(prince);
            if (prince.exists) {
                prince.transformInto(PRINCE_ALI);
            }
        }
    });
};

/** Gone with his rescuer's last word, if he is still in the middle of that escape. */
const gone = (player: Player, prince: Npc): void => {
    if (escapes.get(prince) !== player) {
        return;
    }
    escapes.delete(prince);
    if (prince.exists) {
        prince.kill(true);
    }
};

const rescue = (player: Player, prince: Npc): DialogueTree => [
    player => [Mood.happy, `Prince, I come to rescue you.`],
    prince => [Mood.neutral, `That is very very kind of you, how do I get out?`],
    player => [Mood.happy, `With a disguise. I have removed the Lady Keli. She is tied up, but will not stay tied up for long.`],
    ...(hasEscapeKit(player.inventory)
        ? [
              player => [Mood.neutral, `Take this disguise, and this key.`],
              // UNVERIFIED (CQ-32): a video of 18 February 2007 (AYgahiNzRkw, 4:05); Lost City 377 has "You hand over the
              // disguise and key over to Prince Ali." One of 2006 would settle it.
              text => `You hand the disguise and the key to the prince.`,
              execute(() => handOver(player, prince)),
              disguised => [Mood.happy, `Thank you my friend, I must leave you now. My father will pay you well for this.`],
              player => [Mood.happy, `Go to Leela, she is close to here.`],
              execute(() => gone(player, prince)),
              text =>
                  `The prince has escaped, well done! You are now a friend of Al-Kharid and may pass through the Al-Kharid toll gate for free.`,
          ]
        : []),
];

const talk = async (player: Player, prince: Npc, tree: DialogueTree): Promise<void> => {
    // The disguised prince speaks with Keli's face (2004scape's ~chatnpc_specific)
    await dialogue([player, { npc: prince, key: 'prince' }, { npc: LADY_KELI, key: 'disguised', name: 'Prince Ali' }], tree);
    // A player who walked off mid-escape does not leave him standing there disguised
    gone(player, prince);
};

export const talkToPrince: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) === Stage.tiedKeli) {
        await talk(player, npc, rescue(player, npc));
        return;
    }
    await talk(player, npc, [
        prince => [
            Mood.neutral,
            `I owe you my life for that escape. You cannot help me this time, they know who you are. Go in peace, friend of Al-Kharid.`,
        ],
    ]);
};

/** The skirt, the wig or the paste handed to him starts the escape, once Keli is tied up. */
export const disguiseOnPrince: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (stageOf(player) !== Stage.tiedKeli) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await talk(player, npc, rescue(player, npc));
};
