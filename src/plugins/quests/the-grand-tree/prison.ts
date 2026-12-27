import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { stepThrough } from '@plugins/objects/doors/walk-through-door';
import { makesRoomAt } from '@plugins/quests/makes-room';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { doubtsGlough } from './king';
import { besideThem, comesFor, goesTo, nearestTo } from './people';
import { CHARLIE, GUARD, KING, Stage, goesFrom, stageOf } from './stages';

/** The two cells at the top of the Grand Tree, Charlie in the one: charlie.rs2, and the end of glough.rs2. UNVERIFIED (CQ-119). */
export const TOP_OF_TREE: Area = { x: 2456, y: 3488, w: 20, h: 24, level: 3 };
const CELL = new Position(2464, 3496, 3);
const CHARLIES_CELL = new Position(2464, 3495, 3);
const DOOR = { id: 3367, open: 1546, at: new Position(2465, 3496, 3) } as const;
const TURNED = 1;
const LOCK = 'rs:sound/locked';

const wantsCharlie = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage >= Stage.maySeePrisoner && stage <= Stage.foundPlans;
};

const CHARLIE_STAYS = 500;
/**
 * Charlie is there for whoever is to find him, for 500 ticks, and for as long as one of them is still up there: Lost City has him go
 * before their eyes, until they have been down a ladder and up again.
 */
export const seesCharlie = async (player: Player): Promise<void> => {
    if (!wantsCharlie(player) || !areaContains(TOP_OF_TREE, player.position) || nearestTo(CHARLIES_CELL, player, CHARLIE, 0)) {
        return;
    }
    const { instance } = player;
    const charlie = await activeWorld.spawnNpc(CHARLIE, CHARLIES_CELL.copy(), 'EAST', 0, instance, { respawn: false });
    const isWanted = (): boolean =>
        [...instance.players.values()].some(other => areaContains(TOP_OF_TREE, other.position) && wantsCharlie(other));
    do {
        await schedule(CHARLIE_STAYS);
    } while (charlie.exists && isWanted());
    if (charlie.exists) {
        charlie.despawn();
    }
};

// --- What he knows ---

const tellsOfShipyard: DialogueTree = [
    charlie => [Mood.shifty, `I shouldn't tell you this adventurer.`],
    charlie => [Mood.neutral, `But if you want to get to the bottom of this\nyou should go and talk to the Karamja Shipyard foreman.`],
    player => [Mood.quiz, `Why?`],
    charlie => [
        Mood.neutral,
        `Glough sent me to Karamja to meet him. I delivered a large amount of gold. For what? I don't know. He may be able to tell you what Glough's up to. That's if you can get out of here. You'll find him in the`,
    ],
    charlie => [
        Mood.neutral,
        `Karamja Shipyard, east of Shilo village. Be careful! If he discovers you're not working for Glough there'll be trouble! The sea men use the password Ka-Lu-Min.`,
    ],
    player => [Mood.happy, `Thanks Charlie!`],
];

const says = (player: Player): DialogueTree | null => {
    switch (stageOf(player)) {
        case Stage.foundPlans:
            return [
                player => [Mood.angry, `You were right! I searched Glough's chest and found some invasion plans!`],
                charlie => [
                    Mood.angry,
                    `Go to the King and tell him! Finally you have proof. Surely King Narnode will belive you now and set me free!`,
                ],
                player => [Mood.happy, `Hold tight Charlie!`],
                charlie => [Mood.neutral, `I'm not going anywhere!`],
            ];
        case Stage.hasOrder:
            return [
                player => [Mood.quiz, `How are you doing Charlie?`],
                charlie => [Mood.neutral, `I've been better.`],
                player => [Mood.angry, `Glough has some plan to rule RuneScape!`],
                charlie => [Mood.sad, `I wouldn't put it past him, the Gnome's crazy!`],
                player => [Mood.neutral, `I need some proof to convince the King.`],
                charlie => [
                    Mood.neutral,
                    `Hmm...you could be in luck! Before Glough had me\nlocked up I heard him mention that he'd left his\nchest keys at his girlfriend's.`,
                ],
                player => [Mood.quiz, `Where does she live?`],
                charlie => [Mood.neutral, `Just west of the toad swamp.`],
                player => [Mood.neutral, `OK, I'll see what I can find.`],
                execute(() => goesFrom(player, Stage.hasOrder, Stage.heardOfKey)),
            ];
        case Stage.outOfPrison:
            return [
                player => [Mood.sad, `I can't figure this out Charlie!`],
                charlie => [
                    Mood.neutral,
                    `Go and see the foreman in the Karamja jungle, there's a shipyard there, you might find some clues. Don't forget the password is Ka-Lu-Min; if they realise that you're not working for Glough there'll be trouble!`,
                ],
            ];
        case Stage.foundJournal:
            return [player => [Mood.angry, `I think Glough is trying to cover something up!`], ...tellsOfShipyard];
        case Stage.heardPrisoner:
            return [
                player => [Mood.neutral, `Hello Charlie.`],
                charlie => [Mood.neutral, `Hello adventurer. Have you figured out what's going on?`],
                player => [Mood.neutral, `No idea.`],
                charlie => [Mood.neutral, `To get to the bottom of this you'll need to search Glough's home.`],
            ];
        case Stage.maySeePrisoner:
            return [
                player => [Mood.neutral, `Tell me. Why would you want to kill the Grand Tree?`],
                charlie => [Mood.shock, `What do you mean?!`],
                player => [Mood.laugh, `Don't tell me, you just happened\nto be caught carrying Daconia rocks!`],
                charlie => [Mood.sad, `All I know is that I did what I was asked.`],
                player => [Mood.confused, `I don't understand.`],
                charlie => [
                    Mood.neutral,
                    `Glough paid me to go to this gnome on a hill.\nI gave the gnome a seal and he gave me\nsome rocks to give to Glough.`,
                ],
                charlie => [
                    Mood.sad,
                    `I've been doing it for weeks, this time though Glough locked me up here! I just don't understand it.`,
                ],
                player => [Mood.angry, `Sounds like Glough is hiding something!`],
                execute(() => goesFrom(player, Stage.maySeePrisoner, Stage.heardPrisoner)),
                charlie => [Mood.neutral, `I don't know what he's up to. If you want to find out you'd better search his home.`],
                player => [Mood.neutral, `OK. Thanks Charlie.`],
                charlie => [Mood.neutral, `Good luck!`],
            ];
        default:
            return null;
    }
};

const KING_COMES_TO = new Position(2466, 3496, 3);
const KING_STAYS = 200;
const DOOR_STANDS_OPEN = standsFor(7);

/** The King, who has them let out: he stops a tile before the door, for they step out onto the one behind it. */
const isLetOut = async (player: Player): Promise<void> => {
    const king =
        nearestTo(CELL, player, KING, 5) ??
        (await comesFor(player, KING, new Position(CELL.x + 3, CELL.y, CELL.level), 'WEST', KING_STAYS));
    // A tick there before he sets off
    if (!(await waitsThere(player, 0))) {
        return;
    }
    await makesRoomAt(KING_COMES_TO, player);
    void goesTo(king, KING_COMES_TO);
    if (!(await waitsThere(player, 2))) {
        return;
    }
    king.face(player);
    const isHeard = await dialogue(
        [player, { npc: king, key: 'king' }],
        [
            king => [
                Mood.sad,
                `Traveller please accept my apologies!\nGlough had no right to arrest you!\nI just think he's scared of humans.\nLet me get you out of there.`,
            ],
        ],
    );
    if (!isHeard) {
        return;
    }
    const { object: door } = activeWorld.findObjectAtLocation(player, DOOR.id, DOOR.at);
    if (door) {
        void player.instance.replaceGameObject({ ...door, objectId: DOOR.open, orientation: TURNED }, door, DOOR_STANDS_OPEN);
        player.playSound(LOCK);
    }
    await onObstacle(player, async () => {
        stepThrough(player, DOOR.at.copy());
        await pDelay(2);
    });
    if (player.inWorld) {
        await dialogue([player, { npc: king, key: 'king' }], doubtsGlough(player));
    }
};

/** Locked up beside him. */
const talksInCell = async (player: Player): Promise<void> => {
    if (!(await waitsThere(player, 2))) {
        return;
    }
    const isHeard = await dialogue(
        [player, { npc: nearestTo(CHARLIES_CELL, player, CHARLIE, 0) ?? CHARLIE, key: 'charlie', minds: 'any' }],
        [
            charlie => [Mood.sad, `So they got you as well?`],
            player => [Mood.angry, `It's Glough! He's trying to cover something up.`],
            ...tellsOfShipyard,
        ],
    );
    if (isHeard) {
        await isLetOut(player);
    }
};

export const talkToCharlie = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (stageOf(player) === Stage.foundJournal && player.position.equals(CELL)) {
        await talksInCell(player);
        return;
    }
    const tree = says(player);
    if (!tree) {
        player.sendMessage('The prisoner is in no mood to talk.');
        return;
    }
    await dialogue([player, { npc, key: 'charlie' }], tree);
};

// --- Glough's guards ---

const GUARD_COMES_AT = new Position(2476, 3462, 1);
const GUARD_STAYS = 50;
const BY_LADDER = new Position(2477, 3463, 1);
const FACES = new Position(2475, 3463, 1);
const REACHES = 828;

export const isTakenAway = async (player: Player): Promise<void> => {
    await makesRoomAt(GUARD_COMES_AT, player);
    const guard = await comesFor(player, GUARD, GUARD_COMES_AT, 'EAST', GUARD_STAYS);
    await onObstacle(player, async () => {
        await goesTo(guard, besideThem(player));
        await tick();
    });
    if (!(await dialogue([player, { npc: guard, key: 'guard' }], [guard => [Mood.angry, `Come with me!`]]))) {
        return;
    }
    await onObstacle(player, async () => {
        await pDelay(4);
        await walkUpTo(player, BY_LADDER);
        player.face(FACES.copy());
        await tick();
        player.playAnimation(REACHES);
        await tick();
        player.teleport(CELL.copy());
    });
    if (player.inWorld) {
        await talksInCell(player);
    }
};
