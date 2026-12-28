import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { showStage } from '@plugins/objects/staged-object';
import { endsAt, isWithUs } from '@plugins/skills/agility/held';
import { onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { hasAgility } from '@plugins/skills/agility/shortcut-moves';
import { Item, Stage, comesTo, goesFrom, says, stageOf } from './stages';

/** The mound of earth above Ah Za Rhoon: dug open, lit, roped, and in. quest_zombiequeen.rs2 (`ahzarhoon_entrance`). */
export const MOUND = 2217;
export const FISSURE = 2218;
export const ROPED_FISSURE = 2219;
/** The earth falls back into it for everybody, whatever they have done. */
const STAYS_OPEN = standsFor(50);

const Seq = { dig: 830, digLong: 831, stumblesBack: 846, reachesDown: 827 } as const;
/** With each dig, and later into the long one: recorded so 2,236 times of 2,236 and three of three, those with this quest's own "You start digging...". */
const DIG = { sound: 'rs:sound/digspade', intoLong: 25 } as const;
/** What burns, and goes out as it falls. RuneScape's today takes a bullseye lantern too. */
export const LIGHTS = ['rs:lit_candle', 'rs:lit_candle:34', 'rs:lit_black_candle', 'rs:lit_torch', 'rs:torch'] as const;
const CALLED: Record<string, string> = { 'rs:lit_black_candle': 'lit black candle', 'rs:lit_torch': 'lit torch', 'rs:torch': 'lit torch' };

type Clicked = Pick<ObjectInteractionAction, 'player' | 'object'>;
const shows = ({ player, object }: Clicked, form: number): void => {
    void showStage(player.instance, object, form, STAYS_OPEN);
};

const SMALL_FISSURE = `You see a small fissure in the granite that you might just be able to crawl through.`;
const TRY_TO_CRAWL = `Do you want to try to crawl through the fissure?`;

/** Somebody else's hole, to one who has not dug it. */
const isFilledIn = (action: Clicked): boolean => {
    if (action.object.objectId === MOUND || stageOf(action.player) >= Stage.dugMound) {
        return false;
    }
    action.player.sendMessage('Some earth falls down and fills in the fissure.');
    shows(action, MOUND);
    return true;
};

const looks = (action: Clicked): string => {
    const { player, object } = action;
    if (stageOf(player) >= Stage.ropedMound) {
        shows(action, ROPED_FISSURE);
        return `${SMALL_FISSURE} You can see that a rope is attached nearby.`;
    }
    const isOpen = object.objectId === FISSURE;
    shows(action, FISSURE);
    return `${SMALL_FISSURE} ${isOpen ? `Beyond the fissure is a long fall.` : `It's very dark beyond the fissure.`}`;
};

export const looksAtMound = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (isFilledIn(action)) {
        return;
    }
    if (stageOf(player) >= Stage.dugMound) {
        await says(player, looks(action));
        return;
    }
    if (stageOf(player) === Stage.notStarted) {
        await says(player, `It just looks like some bumpy ground.`);
        return;
    }
    comesTo(player, Stage.foundMound);
    await says(player, `It looks as if something is buried here.`);
};

export const searchesMound = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (isFilledIn(action)) {
        return;
    }
    if (stageOf(player) < Stage.dugMound) {
        if (stageOf(player) === Stage.notStarted) {
            await says(player, `It just looks like some bumpy ground.`);
            return;
        }
        comesTo(player, Stage.searchedMound);
        await says(player, `It looks as if something is buried here. You may need some tools to excavate further.`);
        return;
    }
    let goesIn = false;
    let thinksBetter = false;
    const seen = looks(action);
    await dialogue(
        [player],
        [
            // Both games', with a rope there
            text =>
                stageOf(player) >= Stage.ropedMound
                    ? `${SMALL_FISSURE} You can see that a rope is attached nearby, would you like to climb down?`
                    : `${seen} ${TRY_TO_CRAWL}`,
            options =>
                titled('Climb into the fissure?', [
                    `Yes, I'll give it a go!`,
                    [execute(() => (goesIn = true))],
                    `No thanks, I'm having second thoughts.`,
                    [text => `You think better of attempting to squeeze into the fissure.`, execute(() => (thinksBetter = true))],
                ]),
        ],
    );
    if (thinksBetter) {
        player.forceChat('It looks very dangerous, and dark... Scary!');
    } else if (goesIn) {
        await climbsIn(player);
    }
};

const IN_THE_CRACK = new Position(2922, 3000, 0);
const FOOT_OF_THE_ROPE = new Position(2898, 9401, 0);
const climbsIn = async (player: Player): Promise<void> => {
    if (stageOf(player) === Stage.dugMound) {
        await says(player, `The fissure looks very dark, you're not sure what lies beyond.`);
        return;
    }
    if (stageOf(player) === Stage.litMound) {
        await says(
            player,
            `It looks like there is a steep drop just after the fissure. It may be dangerous to try to climb down without any sort of support.`,
        );
        return;
    }
    await tick();
    if (!isWithUs(player)) {
        return;
    }
    if (!hasAgility(player, 32, 'You need a level 32 agility to attempt this.')) {
        return;
    }
    await endsAt(
        player,
        FOOT_OF_THE_ROPE,
        async () => {
            player.sendMessage('You start to contort your body...');
            player.teleport(IN_THE_CRACK.copy());
            await tick();
            player.sendMessage('With some difficulty you manage to push yourself through the small crack in');
            player.sendMessage('the rock.');
            player.playAnimation(Seq.reachesDown);
            await tick();
            player.sendMessage('You cleverly use the rope to slowly lower yourself to the floor.');
        },
        () => {
            player.skills.addExp('agility', 3);
            goesFrom(player, Stage.ropedMound, Stage.inAhZaRhoon);
        },
    );
};

const DIGS = [
    'You dig a small hole and almost immediately hit granite.',
    'You excavate the hole a bit more...',
    'And see that there is a small fissure...',
];
/** With the spade in the hand, or used on it. */
export const digsMound = async (action: Clicked): Promise<void> => {
    const { player, object } = action;
    const stage = stageOf(player);
    player.face(new Position(object.x + 1, object.y + 1, object.level), false, false, false);
    if (stage === Stage.notStarted) {
        await says(player, `You start digging...\nBut without knowing what you're digging for...\nYou decide to give up.`);
        return;
    }
    if (stage >= Stage.dugMound) {
        await onObstacle(player, async () => {
            shows(action, stage >= Stage.ropedMound ? ROPED_FISSURE : FISSURE);
            player.playAnimation(Seq.dig);
            player.playSound(DIG.sound);
            await pDelay(1);
            player.playAnimation(Seq.stumblesBack);
            await pDelay(1);
        });
        if (isWithUs(player)) {
            await says(player, `You have already excavated this area. Your spade clangs against the granite.`);
        }
        return;
    }
    comesTo(player, Stage.dugMound);
    await onObstacle(player, async () => {
        player.sendMessage('You start digging...');
        player.playAnimation(Seq.digLong);
        player.playSound(DIG.sound, 1, DIG.intoLong);
        for (const line of DIGS) {
            await pDelay(1);
            player.sendMessage(line);
        }
        await pDelay(1);
        shows(action, FISSURE);
        player.sendMessage('You might just be able to crawl through it...');
        await pDelay(1);
        player.playAnimation(-1);
    });
};

const { rope } = Item;
export const ropesFissure = async (action: ItemOnObjectAction): Promise<void> => {
    const { player } = action;
    if (isFilledIn(action)) {
        return;
    }
    if (stageOf(player) === Stage.dugMound) {
        player.sendMessage(`It's too dark to clearly see where to fix that.`);
        return;
    }
    if (stageOf(player) >= Stage.ropedMound) {
        player.sendMessage('There is already a rope attached!');
        return;
    }
    player.playAnimation(Seq.reachesDown);
    await tick();
    if (!isWithUs(player) || player.removeFirstItem(rope) === -1) {
        return;
    }
    shows(action, ROPED_FISSURE);
    goesFrom(player, Stage.litMound, Stage.ropedMound);
    await dialogue([player], [item => [rope, `You see where to attach the rope very clearly. You secure the rope well.`]]);
};

export const lightsFissure = async (action: ItemOnObjectAction): Promise<void> => {
    const { player, item } = action;
    if (isFilledIn(action)) {
        return;
    }
    if (stageOf(player) > Stage.litMound) {
        player.sendMessage('You have already seen inside the fissure.');
        return;
    }
    const light = LIGHTS.find(key => gameId(key) === item.itemId)!;
    const called = CALLED[light] ?? 'lit candle';
    player.playAnimation(Seq.reachesDown);
    await tick();
    if (!isWithUs(player) || player.removeFirstItem(light) === -1) {
        return;
    }
    goesFrom(player, Stage.dugMound, Stage.litMound);
    await dialogue(
        [player],
        [
            item => [
                light,
                `You drop the ${called} into the fissure and see that there is quite a large drop after you get through the hole. There is a good anchor point nearby onto which you could tie a rope.`,
            ],
            text => `The ${called} burns out.`,
            text => `Some rope might help here.`,
        ],
    );
};
