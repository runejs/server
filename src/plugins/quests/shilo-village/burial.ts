import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { freeTileAround } from '@plugins/combat/core/squares';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside, waitsThere } from '@plugins/quests/waits-there';
import { puffOfSmoke } from '@plugins/random-events/core/smoke';
import { Item, carries, gives, says } from './stages';

/** Zadimus laid to rest before the statue of Tai Bwo Wannai: quest_zombiequeen.rs2 (`bury_zadimus_corpse`). */
const SACRED_GROUND: Area = { x: 2794, y: 3087, w: 5, h: 4, level: 0 };
const SPIRIT = 'rs:spirit_of_zadimus';
const Seq = { digs: 830, laysDown: 827 } as const;
const DIG_SOUND = 'rs:sound/digspade';

const riseAsTheyBury = async (player: Player): Promise<void> => {
    const at = freeTileAround(player, player.position, 1, 1) ?? player.position.copy();
    player.face(at, false, false, false);
    player.playAnimation(Seq.digs);
    player.playSound(DIG_SOUND);
    player.sendMessage('You dig a hole for the remains.');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('You lay the remains of Zadimus to rest.');
    player.playAnimation(Seq.laysDown);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    // Laid down, and the shard come up for it: whoever is gone before he has spoken out has it all the same
    if (player.removeFirstItem(Item.zadimus) === -1) {
        return;
    }
    gives(player, Item.shard);
    await says(player, `You hear an unearthly moaning sound as you see an apparition materialise right in front of you.`);
    puffOfSmoke(player.instance, at);
    await activeWorld.ticks(1);
    if (!player.inWorld) {
        return;
    }
    const spirit = await activeWorld.spawnNpc(SPIRIT, at, 'SOUTH', 0, player.instance, { respawn: false });
    try {
        await dialogue(
            [player, { npc: spirit, key: 'spirit' }],
            [
                spirit => [
                    Mood.neutral,
                    `You have released me from my torture, and now I shall aid you. You seek to dispell the one who tortured and killed me. Remember this... 'I am the key, but only kin may approach her.'`,
                ],
            ],
        );
    } finally {
        if (spirit.exists) {
            spirit.despawn();
        }
    }
    await dialogue(
        [player],
        [
            item => [
                Item.shard,
                `The apparition disappears into the ground where you buried the corpse. You see the ground in front of you shake as a shard of bone forces its way to the surface. You take the bone shard and place it in your inventory.`,
            ],
        ],
    );
};

export const buriesZadimus = async (player: Player): Promise<void> => {
    player.sendMessage('You feel an unearthly compunction to bury this corpse!');
    if (!(await waitsBeside(player, 1)) || !carries(player, Item.zadimus)) {
        return;
    }
    if (areaContains(SACRED_GROUND, player.position)) {
        await riseAsTheyBury(player);
        return;
    }
    await says(
        player,
        `You hear a ghostly wailing sound coming from the corpse and a whispering voice says,'Let me rest in a sacred place and assist you I will'`,
    );
};
export const buriesCorpse: itemInteractionActionHandler = ({ player }) => void buriesZadimus(player);
