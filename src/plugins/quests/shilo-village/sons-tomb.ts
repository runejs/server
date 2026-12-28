import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { Mood } from '@plugins/quests/mesanim';
import { waitsBeside } from '@plugins/quests/waits-there';
import { endsAt, isWithUs } from '@plugins/skills/agility/held';
import { CLIMBING, Glide, Sound, glide, hurt, keepsFooting, pDelay, walkOver, walkOverTo } from '@plugins/skills/agility/obstacles';
import { hasAgility } from '@plugins/skills/agility/shortcut-moves';
import { RASHILIYIA, comesInMist, mistAt } from './queen';
import { Item, QUEST_ID, Stage, carries, gives, goesFrom, hasOne, hasPommel, isDone, notes, notesOf, says, stageOf } from './stages';

/** Cairn Isle and the tomb of Bervirius under it, where his mother is laid beside him: quest_zombiequeen.rs2 (`zqrocks`, `zqdolmen`, `zqhandholds`). */

export const looksAtRocks: objectInteractionActionHandler = ({ player }) =>
    void says(player, `These rocks look like they have been stacked uniformly.`);

const CORRIDOR = new Position(2760, 9389, 0);
const REACHES_DOWN = 827;
const SQUEEZES = scriptedStance(765, 765);
const CRAWL_HOLDS = [170, 253] as const;
const STUCK_HURTS = 3;

const getsStuck = (player: Player, rocks: Position): Promise<void> => {
    const before = player.position.copy();
    return endsAt(
        player,
        before,
        async () => {
            player.overrideStance(SQUEEZES);
            await walkOverTo(player, rocks);
            player.sendMessage('You manage to get yourself stuck.');
            await pDelay(1);
            player.sendMessage('You have to wrench yourself free to get out.');
            await pDelay(2);
            player.sendMessage('You manage to pull yourself out, but are hurt in the process.');
            player.overrideStance(null);
            player.teleport(before.copy());
            await pDelay(1);
            player.sendMessage(`Maybe you'll have better luck next time?`);
        },
        () => {
            player.overrideStance(null);
            hurt(player, STUCK_HURTS);
            hurt(player, 0);
        },
    );
};

export const crawlsIntoRocks: objectInteractionActionHandler = async ({ player, object }) => {
    if (!notesOf(player).readTattered) {
        await says(player, `You find nothing of significance. And it does look quite scary.`);
        return;
    }
    let goes: boolean | undefined;
    await dialogue(
        [player],
        [
            text =>
                `You investigate the rocks and find a dank, narrow crawl-way. Do you want to crawl into this dank, dark, narrow, possibly dangerous hole?`,
            options =>
                titled('Crawl into hole?', [
                    `Yes please, I can think of nothing nicer!`,
                    [execute(() => (goes = true))],
                    `No way could you get me to go in there!`,
                    [execute(() => (goes = false))],
                ]),
        ],
    );
    if (goes === false) {
        player.sendMessage('You decide that the surface is the place for you!');
    }
    if (!goes || !hasAgility(player, 32, 'You need an Agility level of at least 32 to squeeze in there.')) {
        return;
    }
    await says(player, `You contort your body and prepare to squirm worm like into the hole.`);
    if (!isWithUs(player)) {
        return;
    }
    player.playAnimation({ id: REACHES_DOWN, delay: 5 });
    if (!keepsFooting(player, ...CRAWL_HOLDS)) {
        await getsStuck(player, new Position(object.x, object.y, object.level));
        return;
    }
    await says(player, `You struggle through the narrow crevice in the rocks.`);
    if (!isWithUs(player)) {
        return;
    }
    goesFrom(player, Stage.leftAhZaRhoon, Stage.inSonsTomb);
    player.teleport(CORRIDOR.copy());
    await says(player, `And drop to your feet into a narrow underground corridor.`);
};

const HANDHOLDS_HOLD = [70, 250] as const;
const TOP = new Position(2764, 2976, 0);
const OUTSIDE = new Position(2765, 2976, 0);
export const climbsHandholds: objectInteractionActionHandler = async ({ player, object }) => {
    const foot = player.position.copy();
    const isSteady = keepsFooting(player, ...HANDHOLDS_HOLD);
    await endsAt(
        player,
        isSteady ? OUTSIDE : new Position(object.x - 1, object.y, object.level),
        async () => {
            player.sendMessage('You attempt to climb the granite rock.');
            player.overrideStance(CLIMBING);
            await walkOverTo(player, new Position(object.x + 1, object.y, object.level));
            if (!isSteady) {
                player.sendMessage('You fall!');
                player.overrideStance(null);
                player.forceChat('Arrggghhhhhh!');
                player.playSound(Sound.STUMBLE_LOOP, 10);
                await glide(player, -1, 0, new Position(object.x - 1, object.y, foot.level), 31, 50, Glide.EAST, 0);
                return;
            }
            player.sendMessage('You manage to climb back out again!');
            await walkOver(player, 2, -1);
            player.overrideStance(null);
            player.teleport(TOP.copy());
            await pDelay(1);
            await walkOver(player, 1, 0);
        },
        () => {
            player.overrideStance(null);
            if (!isSteady) {
                hurt(player, randomBetween(1, 10));
            }
        },
    );
};

// The dolmen

const NOTHING_NEW = 'There is nothing new about this dolmen.';
const isDecorated = (player: Player): string => {
    const things = [hasPommel(player), hasOne(player, Item.crystal)].filter(Boolean).length;
    const lies = ['that there are some items', 'an item', 'nothing'][things];
    return `The dolmen is intricately decorated with the symbol of two crossed palm trees. It might be the family crest? You can see ${lies} on the dolmen.`;
};
export const inspectsDolmen: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_NEW);
        return;
    }
    await says(player, isDecorated(player));
};

/** The writing on it, for whoever has it not: on the scraps that lie there the first time, and on their own papyrus afterwards. */
const copies = (player: Player): DialogueTree => {
    if (hasOne(player, Item.notes)) {
        return [];
    }
    if (!notesOf(player).copiedDolmen) {
        notes(player, { copiedDolmen: true });
        gives(player, Item.notes);
        return [
            item => [
                Item.notes,
                `You find some writing on the dolmen, you grab some nearby scraps of delicate paper together and copy the text as best you can and collect them together as a scroll.`,
            ],
        ];
    }
    const hasMeans = (): boolean => carries(player, Item.papyrus) && carries(player, Item.charcoal);
    if (!hasMeans()) {
        return [text => `You find some writing on the dolmen. You'll need some papyrus and charcoal to make new notes from this dolmen.`];
    }
    const writes = (): DialogueTree => {
        if (!hasMeans()) {
            return [];
        }
        player.removeFirstItem(Item.papyrus);
        gives(player, Item.notes);
        return [
            item => [
                Item.notes,
                `You find some writing on the dolmen, you take some of your papyrus and using the charcoal copy the text as best you can and collect them together as a scroll.`,
            ],
        ];
    };
    return [
        text => `Do you want to take some notes from this dolmen using your papyrus and charcoal?`,
        options => [
            `Yes, I'll make some notes.`,
            [leadTo(writes)],
            `No, I don't want to make any notes.`,
            [text => `You decide not to take any notes from the dolmen.`],
        ],
    ];
};
export const searchesDolmen: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_NEW);
        return;
    }
    const takes = (thing: string, isThere: () => boolean, words: string): DialogueTree => [
        leadTo(() => {
            if (!isThere()) {
                return [];
            }
            gives(player, thing);
            return [item => [thing, words]];
        }),
    ];
    await dialogue(
        [player],
        [
            text => isDecorated(player),
            ...takes(
                Item.pommel,
                () => !hasPommel(player),
                `You find a rusty sword with an ivory pommel. You take the Ivory pommel and place it in your inventory.`,
            ),
            ...takes(
                Item.crystal,
                () => !hasOne(player, Item.crystal),
                `You find a Crystal Sphere. You take the crystal and place it carefully in your inventory.`,
            ),
            leadTo(() => copies(player)),
        ],
    );
};

/** Rashiliyia laid beside her son. */
export const laysToRest = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (stageOf(player) !== Stage.hasRemains) {
        return;
    }
    await dialogue(
        [player],
        [item => [Item.remains, `You carefully place Rashiliyia's remains on the dolmen.\nYou feel a strange vibration in the air.`]],
    );
    const at = freeTileAround(player, player.position, 1, 1) ?? player.position.copy();
    comesInMist(player, at);
    if (!(await waitsBeside(player, 0)) || stageOf(player) !== Stage.hasRemains || !carries(player, Item.remains)) {
        return;
    }
    const queen = await activeWorld.spawnNpc(RASHILIYIA, at, 'SOUTH', 0, player.instance, { respawn: false });
    let isHeard = false;
    try {
        isHeard = await dialogue(
            [player, { npc: queen, key: 'queen' }],
            [
                // Broken so on a picture of the time (Lost City's note)
                queen => [
                    Mood.happy,
                    `You have my gratitude for releasing my spirit.\nI have suffered a vengeful and evil existence.\nI was tricked by Zamorak.\nHe returned my son to me as an undead creature.`,
                ],
                queen => [
                    Mood.happy,
                    `My hatred and bitterness corrupted me. I tried to destroy all life... now I am released. And am grateful to contemplate eternal rest...`,
                ],
            ],
        );
    } finally {
        if (queen.exists) {
            mistAt(player.instance, queen.position);
            queen.despawn();
        }
    }
    if (isHeard && stageOf(player) === Stage.hasRemains && player.removeFirstItem(Item.remains) !== -1) {
        player.sendMessage('Without warning the spirit of Rashiliyia disappears.');
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
