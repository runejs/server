import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerDefeatActionHandler } from '@engine/action/pipe/player-defeat.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { npcNear, tilesApart } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { comesFor, foeOf, isFoeOf, staysOn, vanishes } from '@plugins/quests/own-foe';
import { waitsThere } from '@plugins/quests/waits-there';
import { isPeaceful } from '@plugins/quests/waterfall/tomb';
import { climb, onObstacle } from '@plugins/skills/agility/obstacles';
import { isFremennik, isUnderWay, trialOf, wins } from './stages';
import { THORVALD } from './thorvald';

/**
 * Koschei the deathless, under Thorvald's house, in four forms, each stronger: viking_thorvald.rs2. Beaten or beating, the fourth wins the vote;
 * the first three can kill (a death as any other in January 2007).
 */
const FORMS = [
    'rs:koschei_the_deathless',
    'rs:koschei_the_deathless:1291',
    'rs:koschei_the_deathless:1292',
    'rs:koschei_the_deathless:1293',
];
export const KOSCHEI = FORMS;
const LAST = FORMS.length - 1;
const BLADE = 'rs:fremennik_blade';

const GROUND = new Position(2671, 10098, 2);
const BY_THE_LADDER = new Position(2666, 3694, 0);
const ON_THE_ROOF = new Position(2667, 3692, 1);
const isDownThere = ({ x, y, level }: Position): boolean => level === 2 && x >= 2624 && x <= 2687 && y >= 10048 && y <= 10111;

const CLIMBS = 828;
const HEALS = 1057;
const KNEELS = 1331;
/**
 * viking_drop_to_knee_and_backtoready: begins as the kneeling ends, and ends as one stands. In OSRS one gets up so wherever one comes to (recording 1858,
 * t8908). UNVERIFIED (FT-44): that it is played here, and in this tick: Lost City 289 leaves them to spring up from the knee. A film would settle it.
 */
const GETS_UP = 1332;
const PUFF = 86;
const PUFF_SOUND = 'rs:sound/smokepuff';
const HEARD_FROM = 10;
/** Of 25 comings in Old School, by the script's author: from 21 to 70. */
const COMES_WITHIN = [20, 70] as const;
const STAYS = 1000;
/** UNVERIFIED (FT-5): how long the last form waits: ten minutes, OSRS's; Lost City 289 has 2,000 ticks. A film of him leaving would settle it. */
const LAST_STAYS = 1000;
const SPEAKS_WITHIN = 11;
const THORVALD_HEARS = 5;

const threatens = (player: Player): string => {
    const name = player.displayName;
    const SHOUTS = [
        `Prepare to die, ${name}!`,
        `I will crush your dead bones!`,
        `Outerlander... you have made a mistake coming down here!`,
        `What kind of a person calls ${player.appearance.gender === 0 ? 'him' : 'her'}self ${name}?`,
        `You have no idea of my true power, outerlander!`,
        `Today is the day you die, outerlander!`,
        `${name}! Meet your doom!`,
        `Prepare to face my power, outerlander!`,
    ];
    return SHOUTS[randomBetween(0, SHOUTS.length - 1)];
};

const puffAt = (npc: Npc): void => {
    npc.instance.playGraphic(npc.position, PUFF, 0, 0);
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, PUFF_SOUND, 1, HEARD_FROM, HEARD_FROM);
};

const setsOn = async (koschei: Npc, player: Player): Promise<void> => {
    if (!koschei.exists || tilesApart(player.position, koschei.position) > SPEAKS_WITHIN) {
        return;
    }
    koschei.say(threatens(player));
    await schedule(1);
    if (koschei.exists && isFoeOf(koschei, player) && activeWorld.playerOnline(player)) {
        turnOn(koschei, player);
    }
};

/** Which time down there each player is in: he comes only for the one he was sent for. */
const visits = new WeakMap<Player, object>();

const isAwaited = async (player: Player): Promise<void> => {
    isAlone(player);
    const visit = {};
    visits.set(player, visit);
    await schedule(randomBetween(...COMES_WITHIN));
    if (visits.get(player) !== visit || !activeWorld.playerOnline(player) || !isDownThere(player.position)) {
        return;
    }
    const koschei = await comesFor(player, FORMS[0], { refusal: 'That is not your opponent!', stays: STAYS, hasArrow: true });
    if (!koschei) {
        return;
    }
    puffAt(koschei);
    await setsOn(koschei, player);
};

const isAlone = (player: Player): void => {
    visits.delete(player);
    const koschei = foeOf(player, FORMS);
    if (koschei) {
        vanishes(koschei);
    }
};

const isUnarmed = (player: Player): boolean =>
    [...player.inventory.items, ...player.equipment.items].every(item => !item || isPeaceful(item.itemId));

export const climbsDown: objectInteractionActionHandler = async ({ player }) => {
    const thorvaldSays = async (tree: DialogueTree): Promise<void> => {
        const thorvald = npcNear(player, THORVALD, THORVALD_HEARS);
        if (thorvald) {
            await dialogue([player, { npc: thorvald, key: 'thorvald' }], tree);
        }
    };
    const state = trialOf(player, 'thorvald');
    if (isFremennik(player)) {
        await dialogue(
            [player],
            [
                player => [
                    Mood.neutral,
                    `I'd really rather not go back down there again, now that I have been accepted as a member of the Fremennik clan.`,
                ],
            ],
        );
    } else if (state === 'won') {
        await dialogue(
            [player],
            [
                player => [
                    Mood.neutral,
                    `I'd really rather not go back down there again, now that I have Thorvald's vote at the council of elders.`,
                ],
            ],
        );
    } else if (!isUnderWay(player) || !state) {
        await thorvaldSays([
            thorvald => [
                Mood.neutral,
                `Outerlander... do not test my patience. I do not take kindly to people wandering in here and acting as though they own the place.`,
            ],
        ]);
    } else if (!isUnarmed(player)) {
        await thorvaldSays([
            thorvald => [Mood.neutral, `You may not enter the battleground with any armour or weaponry of any kind.`],
            thorvald => [
                Mood.neutral,
                `If you need to place your equipment into your bank account, I recommend that you speak to the seer, who knows a spell that will do that for you.`,
            ],
        ]);
    } else {
        player.teleport(GROUND.copy());
        player.playAnimation(CLIMBS);
        player.face(new Position(GROUND.x, GROUND.y - 1, GROUND.level));
        void isAwaited(player);
        if (await waitsThere(player, 2)) {
            player.sendMessage('Explore this battleground and find your foe...');
        }
    }
};

export const climbsUp: objectInteractionActionHandler = async ({ player }) => {
    isAlone(player);
    await climb(player, 0, BY_THE_LADDER.copy());
};
/** Between the house and its roof, which is only a ladder. */
export const toTheRoof: objectInteractionActionHandler = async ({ player }) =>
    climb(player, 0, new Position(player.position.x, player.position.y, 1));
export const offTheRoof: objectInteractionActionHandler = async ({ player }) =>
    climb(player, 0, new Position(player.position.x, player.position.y, 0));

/** UNVERIFIED (FT-7): that the prayer is lost once, as the form changes: Lost City 289, and Old School until 6 February 2014. */
const losesPrayer = (player: Player): boolean => {
    const { prayer } = player.skills;
    if (prayer.level <= 0) {
        return false;
    }
    player.skills.setLevel('prayer', 0);
    return true;
};

const saysOf = (player: Player, form: number): DialogueTree => {
    switch (form) {
        case 0:
            return [
                koschei => [
                    Mood.neutral,
                    `It seems you have some idea of combat after all, outerlander! I will not hold back so much this time!`,
                ],
            ];
        case 1:
            return [koschei => [Mood.neutral, `Impressive start... But now we fight for real!`]];
        case 2:
            return losesPrayer(player)
                ? [
                      koschei => [
                          Mood.neutral,
                          `You show some skill at combat... I will hold back no longer! This time you lose your prayer however, and fight like a warrior!`,
                      ],
                  ]
                : [koschei => [Mood.neutral, `You show some skill at combat... I will hold back no longer!`]];
        default:
            return [
                koschei => [
                    Mood.shock,
                    `Incredible... a mere outerlander... has somehow managed... to defeat ME?!?! You have passed the trial, outerlander. Speak to Thorvald. Take this blade as reward.`,
                ],
            ];
    }
};

const failsToImpress = async (player: Player, koschei: Npc): Promise<void> => {
    await schedule(LAST_STAYS);
    if (koschei.exists && isFoeOf(koschei, player) && isDownThere(player.position)) {
        isAlone(player);
        player.sendMessage('You have failed to impress Koschei. He has left in disgust.');
        player.sendMessage('You will need to improve your combat skills before challenging him again.');
    }
};

export const formIsBeaten: npcDefeatActionHandler = async ({ npc: koschei, killer, spare }) => {
    if (!killer || !isPlayer(killer) || !isFoeOf(koschei, killer)) {
        return;
    }
    const player = killer;
    const form = FORMS.indexOf(koschei.key);
    spare();
    standDown(koschei, player, form < LAST ? { as: FORMS[form + 1] } : {});
    koschei.playAnimation(HEALS);
    if (form < LAST) {
        staysOn(koschei, form + 1 === LAST ? LAST_STAYS + 1 : STAYS);
    }
    if (form + 1 === LAST) {
        void failsToImpress(player, koschei);
    }
    // Won with the blow: one who leaves the world before he has said so takes it with them
    const hasWon =
        form === LAST
            ? evenIfTheyLeave(player, () => {
                  wins(player, 'thorvald');
                  giveOrDrop(player, { itemId: gameId(BLADE), amount: 1 });
              })
            : undefined;
    await schedule(1);
    if (koschei.exists && activeWorld.playerOnline(player) && tilesApart(player.position, koschei.position) <= SPEAKS_WITHIN) {
        // However much of it they hear out: a box closed by walking off must not leave him standing there
        await dialogue([player, { npc: koschei, key: 'koschei' }], saysOf(player, form));
    }
    if (!hasWon) {
        await setsOn(koschei, player);
        return;
    }
    if (activeWorld.playerOnline(player)) {
        player.sendMessage('Congratulations! You have completed the warriors trial!');
    }
    hasWon();
    if (koschei.exists) {
        puffAt(koschei);
    }
    isAlone(player);
};

const comesRound = async (player: Player, koschei: Npc): Promise<void> => {
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.playAnimation(KNEELS);
    if (!(await waitsThere(player, 3))) {
        return;
    }
    player.sendMessage('Oh dear you are...');
    player.teleport(ON_THE_ROOF.copy());
    if (!(await waitsThere(player, 4))) {
        return;
    }
    if (koschei.exists) {
        puffAt(koschei);
    }
    isAlone(player);
    setHitpoints(player, maxHitpointsOf(player));
    player.skills.setLevel('prayer', player.skills.prayer.levelForExp);
    player.playAnimation(GETS_UP);
    player.sendMessage('...still alive somehow?');
    player.sendMessage("Congratulations! You have passed the warrior's trial!");
};

/** Whoever falls to the last form has shown what Thorvald wanted to see: they kneel, and wake up on his roof. */
export const fallsToKoschei: playerDefeatActionHandler = async ({ player, killer, spare }) => {
    const koschei = foeOf(player, [FORMS[LAST]]);
    if (!koschei || killer !== koschei || !isDownThere(player.position)) {
        return;
    }
    spare();
    setHitpoints(player, 1);
    standDown(koschei, player);
    // Before anything is seen of it, so that nobody who leaves the world meanwhile has fought for nothing
    wins(player, 'thorvald');
    await onObstacle(player, () => comesRound(player, koschei));
    const [thorvald] = activeWorld.findNpcsByKey(THORVALD, player.instance.instanceId);
    if (thorvald && player.position.equals(ON_THE_ROOF)) {
        await dialogue(
            [player, { npc: thorvald, key: 'thorvald' }],
            [
                thorvald => [
                    Mood.laugh,
                    `Hahaha! Well fought outerlander! Now come down from there, you have passed my trial with flying colours!`,
                ],
                player => [Mood.confused, `But... I don't understand... I did not manage to beat Koschei...`],
                thorvald => [
                    Mood.neutral,
                    `I did not say you had to, outerlander! All I asked was that you fought to the death! And you did! The death was your own!`,
                ],
                thorvald => [
                    Mood.neutral,
                    `I was not interested in how strong you are! I was interested in how BRAVE you are! You fought a superior enemy to your very last breath - THAT is bravery.`,
                ],
                thorvald => [
                    Mood.neutral,
                    `I would be honoured to represent you to the council as worthy of being a Fremennik after watching that superb battle!`,
                ],
            ],
        );
    }
};

/** Dead of one of his first three forms, or by anything else. */
export const diesDownThere: playerDeathActionHandler = ({ player }) => {
    if (visits.has(player)) {
        isAlone(player);
    }
};

/** Nobody wakes up down there: Lost City 289 puts whoever logs in there back at the top of the ladder. */
export const wakesAbove: playerInitActionHandler = ({ player }) => {
    if (isDownThere(player.position)) {
        player.teleport(BY_THE_LADDER.copy());
    }
};
