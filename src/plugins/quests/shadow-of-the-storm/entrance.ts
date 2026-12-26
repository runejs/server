import { PASS } from '@engine/action/hook/action-hook';
import { type objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import type { ArenaCloseReason } from '@engine/world/arena';
import { Mood } from '@plugins/quests/mesanim';
import { choosesSkill } from './reward';
import { BEFORE_THE_DOOR, type Room, onFloor, opensRoom, roomOf } from './room';
import { FIRST_PLACES, LOOKS, type Name, SECOND_PLACES, intoThroneRoom } from './scenes';
import { laysDenathsSigil } from './sigils';
import { songOfTheStorm } from './song';
import { Dave, Golem, Priest, Stage, setStage, stageOf, stateOf, update } from './stages';
import { asksWhatTheyWish, vouches } from './wizards';

/** In by the door that The Golem opened, and out by the portal: a room of the player's own for as long as the wizards are there. */
const DISCIPLES = ['patrick', 'eric', 'jennifer', 'matthew', 'tanya'] as const satisfies Name[];
const LEFT_BEHIND = ['matthew', 'jennifer', 'patrick'] as const satisfies Name[];
const COMES_IN_WITH_DAVE = onFloor({ x: 2720, y: 4883 });

/**
 * Leaving while the demon stands there, in whatever way, sends him home: they are in their circle again when the player comes back, and
 * the words are to be said once more.
 *
 * UNVERIFIED (CQ-110 j): ours. Nobody leaves the fight or dies in it in the recordings, and no other source says what becomes of him.
 */
export const demonGoesHome = (player: Player): void => {
    if (stageOf(player) === Stage.demonHere) {
        setStage(player, Stage.eightAgain);
    }
};

const enters = (player: Player, entrance?: Parameters<typeof opensRoom>[1]): Room => {
    const room = opensRoom(player, entrance);
    room.arena.onClose((_reason: ArenaCloseReason) => {
        demonGoesHome(player);
        songOfTheStorm(player);
    });
    return room;
};

const whoCameBack = (player: Player): Name[] => {
    const { dave, badden, reen, golem } = stateOf(player);
    return [
        ...(dave === Dave.inRoom ? (['dave'] as const) : []),
        ...(badden === Priest.inRoom ? (['badden'] as const) : []),
        ...(reen === Priest.inRoom ? (['reen'] as const) : []),
        ...(golem === Golem.hasSigil ? (['golem'] as const) : []),
    ];
};

const allCome = async (room: Room, names: readonly Name[]): Promise<void> => {
    await Promise.all(names.map(name => room.comes(name)));
};

/** Whoever is there by now, and where they are. */
const fills = async (room: Room): Promise<void> => {
    const { player } = room;
    const stage = stageOf(player);
    if (stage < Stage.firstRitual) {
        await allCome(room, ['denath', ...DISCIPLES]);
        return;
    }
    if (stage === Stage.firstRitual) {
        await allCome(room, ['denath', 'dave', ...DISCIPLES]);
        room.stand(FIRST_PLACES);
        return;
    }
    if (stage < Stage.demonDead) {
        room.showPortal(true);
        laysDenathsSigil(room);
        await allCome(room, [...LEFT_BEHIND, ...whoCameBack(player)]);
        if (stage === Stage.eightAgain) {
            room.stand(SECOND_PLACES);
        }
        return;
    }
    await allCome(room, ['jennifer', 'patrick', ...whoCameBack(player)]);
    await choosesSkill(player, true);
};

/** Dave has seen that the player is evil: the room, and what Denath has to offer. */
export const isTakenIn = async (player: Player): Promise<void> => {
    setStage(player, Stage.inGroup);
    // Reen has done what kept him in Al Kharid (572 t827)
    update(player, { reen: Priest.inUzer });
    const room = enters(player, COMES_IN_WITH_DAVE);
    await fills(room);
    const dave = await room.comes('dave', { x: 2720, y: 4883 }, 'NORTH');
    dave.haltRandomMovement();
    const denath = room.get('denath') as Npc;
    if ((await playCutscene(player, intoThroneRoom, { cast: { dave, denath } })) !== 'finished') {
        return;
    }
    const speakers = [player, { npc: dave, key: 'dave' }, { npc: denath, key: 'denath' }];
    if (await dialogue(speakers, vouches(player))) {
        void takesHisLeave(room);
        await dialogue(speakers, asksWhatTheyWish);
    }
};

const LEAVES_AFTER = 20;
/** Up the room from the portal (572 t869 on); he is at the door again when the player next comes by. */
const takesHisLeave = async (room: Room): Promise<void> => {
    room.get('dave')?.resumeWandering();
    await activeWorld.ticks(LEAVES_AFTER);
    room.leaves('dave');
};

const refuses = (player: Player): Promise<boolean> =>
    dialogue([player, { npc: LOOKS.dave[0], key: 'dave' }], [dave => [Mood.angry, `Go away! This is OUR portal now!`]]);

/** Asked before The Golem's own door, which it is for everybody else. */
export const enterDoor: objectInteractionActionHandler = ({ player }) => {
    const stage = stageOf(player);
    if (stage < Stage.started || stage > Stage.demonDead) {
        return PASS;
    }
    if (stage < Stage.inGroup) {
        // UNVERIFIED (CQ-110 b): his words are the transcript's to one who asks him; what a click on the portal itself does is not known
        void refuses(player);
        return;
    }
    player.sendMessage('You step into the portal.');
    const room = enters(player);
    void fills(room);
    return;
};

export const leavesRoom: objectInteractionActionHandler = ({ player }) => {
    if (!roomOf(player)) {
        return PASS;
    }
    player.sendMessage('You step into the portal.');
    player.teleport(BEFORE_THE_DOOR.copy());
    return;
};
