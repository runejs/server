import { findItem } from '@engine/config/config-handler';
import { type CutsceneOutcome, playCutscene } from '@engine/world/actor/player/cutscene/runner';
import { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * A cutscene played in a private copy of Camelot's courtyard while a second player stands beside the first: the hall's
 * large door is taken away and a white knight walks out through the doorway on a tick budget, Merlin steps onto the stage later, the knight shouts and swings, a table and a
 * grail appear and go, a dialogue holds the cutscene's clock until it is clicked through, the knight runs off and
 * leaves in a flash; the player pulls a lever, Merlin throws a wind strike after the knight and the blast knocks the
 * player back a tile. The second player sees none of it; the first ends where they started, free to walk, and the
 * door is back.
 */
describe('a cutscene', () => {
    const START = { x: 2758, y: 3494 };
    const SECOND = { x: 2760, y: 3494 };
    const KNIGHT = 'rs:white_knight';
    const SWING = 422;
    const TABLE = 595;
    const TELEPORT_FLASH = 111;
    const HALL_DOOR = 1519;
    const PARTY_LEVER = 2416;
    const LEVER_PULL = 450;
    const PLAYER_PULLS = 798;
    const WIND_STRIKE = 91;
    const LEVER_AT = { x: 2756, y: 3502 };
    const KNOCKED_TO = { x: 2761, y: 3501 };
    const DOORWAY = { x: 2758, y: 3503 };
    const SHOUT = 'The Grail. Now.';
    const LINE = 'You are no knight of mine.';
    const AFTER_CLICK = 'Begone!';

    const cutscene = Cutscene.parse({
        id: 'harness_knight',
        stage: { around: { x: 2758, y: 3500 } },
        player: { at: { x: 2760, y: 3501 }, face: 'WEST' },
        actors: {
            knight: { npc: KNIGHT, at: { x: 2758, y: 3506 }, face: 'SOUTH' },
            merlin: { npc: 'rs:merlin', at: { x: 2762, y: 3497 }, face: 'WEST', enters: 3 },
        },
        steps: [
            { at: 0, camera: { moveTo: { x: 2754, y: 3495, height: 700 }, lookAt: { x: 2758, y: 3502, height: 150 } } },
            { at: 0, object: { remove: { id: HALL_DOOR, at: DOORWAY } } },
            { at: 0, minimap: 'black' },
            { at: 0, tabs: 'hidden' },
            { at: 1, actor: 'knight', walk: [{ x: 2758, y: 3501 }], ticks: 6 },
            { at: 4, camera: { lookAt: { x: 2758, y: 3501, height: 150 }, speed: { base: 2, scale: 8 } } },
            { at: 8, actor: 'knight', say: SHOUT, anim: SWING },
            { at: 8, actor: 'merlin', face: 'knight' },
            { at: 9, object: { add: { id: TABLE, at: { x: 2756, y: 3501 } } } },
            { at: 9, groundItem: { add: { item: 'rs:holy_grail', at: { x: 2757, y: 3500 } } } },
            { at: 10, actor: 'player', say: 'Never.', face: 'knight' },
            { at: 11, dialogue: [{ who: 'npc', actor: 'merlin', emote: 'ANGRY', text: LINE }] },
            // On the dialogue's tick, after it: played on the click's own tick, as a script resumes on it (Lost City
            // engine-377 network/game/client/handler/ResumePauseButtonHandler.ts:7-12)
            { at: 11, actor: 'player', say: AFTER_CLICK },
            { at: 12, actor: 'knight', run: [{ x: 2758, y: 3506 }], ticks: 3 },
            { at: 12, groundItem: { remove: { item: 'rs:holy_grail', at: { x: 2757, y: 3500 } } } },
            { at: 13, object: { remove: { id: TABLE, at: { x: 2756, y: 3501 } } } },
            { at: 14, object: { add: { id: PARTY_LEVER, at: LEVER_AT } } },
            { at: 15, actor: 'player', anim: PLAYER_PULLS },
            { at: 15, object: { animate: { id: PARTY_LEVER, at: LEVER_AT, anim: LEVER_PULL } } },
            { at: 15, projectile: { from: 'merlin', to: { x: 2758, y: 3506 }, gfx: WIND_STRIKE, ticks: 2 } },
            { at: 16, spotAnim: { id: TELEPORT_FLASH, at: { x: 2758, y: 3506 } } },
            { at: 16, actor: 'knight', despawn: true },
            { at: 17, actor: 'player', exactMove: { to: KNOCKED_TO, ticks: 1, direction: 'WEST' } },
            { at: 17, shake: { axis: 'height', jitter: 2, amplitude: 10, frequency: 40 } },
        ],
        length: 20,
    });

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    let clock = -1;
    let outcome: CutsceneOutcome | undefined;
    const frames = new FrameRecorder(
        'cutscene-steps',
        'A white knight walks into a private copy of the Camelot courtyard, shouts, and runs off.',
    );
    const seen: Record<string, unknown> = {};
    const observed: Observation[] = [];
    const secondObserved: Observation[] = [];

    const knightTile = async (channel: PlayerChannel) => {
        const knight = (await channel.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === 'White Knight');
        return knight ? knight.at : null;
    };
    const doorShown = async (channel: PlayerChannel) =>
        (await channel.look(10)).entities.some(
            entity => entity.type === 'object' && entity.id === HALL_DOOR && entity.at.x === DOORWAY.x && entity.at.y === DOORWAY.y,
        );
    const step = async (shows: string) => {
        const [mine, theirs] = await time.advanceAll(1);
        observed.push(...mine);
        secondObserved.push(...theirs);
        await frames.capture(player, clock, shows);
    };
    const untilClock = async (target: number, shows: (tick: number) => string) => {
        for (let guard = 0; clock < target && guard < 40; guard++) {
            await step(shows(clock));
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: START });
        scene.placeSecondPlayer({ at: SECOND });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        chat = new Conversation(player, time);
        const owner = scene.world.findPlayer(scene.username)!;

        const playing = playCutscene(owner, cutscene, { onTick: tick => (clock = tick) });
        playing.then(result => (outcome = result));

        await untilClock(0, () => 'fading to black over the courtyard');
        seen.heldAtStart = owner.lock.has('cutscene');
        await untilClock(2, () => 'the courtyard from the south-west; the hall door is open and the white knight walks out of it');
        seen.secondSeesKnight = (await knightTile(second)) !== null;
        seen.doorDuring = await doorShown(player);
        seen.secondSeesDoor = await doorShown(second);
        await untilClock(4, () => 'Merlin has appeared east of the player; the knight walks on');
        seen.merlinOnStage = (await player.look(8)).entities.some(entity => entity.type === 'npc' && entity.name === 'Merlin');
        await untilClock(8, () => 'the knight arrives two tiles west of the player; the camera eases toward him');
        seen.knightArrived = await knightTile(player);
        await untilClock(10, () => 'the knight swings and shouts; a table and a grail stand west of the player');
        const look = await player.look(8);
        seen.table = look.entities.some(
            entity => entity.type === 'object' && entity.id === TABLE && entity.at.x === 2756 && entity.at.y === 3501,
        );
        seen.grail = look.groundItems.some(item => item.id === findItem('rs:holy_grail')!.gameId);
        seen.secondSeesTable = (await second.look(8)).entities.some(
            entity => entity.type === 'object' && entity.id === TABLE && entity.at.x === 2756 && entity.at.y === 3501,
        );

        await chat.until(LINE);
        // The client echoes the player's own overhead line into their chatbox, as the game did
        seen.playerLine = (await player.look(0)).chat.some(line => line.text === 'Never.');
        const clockAtDialogue = clock;
        for (let wait = 0; wait < 4; wait++) {
            await step('Merlin speaks in the chatbox; nothing moves while the player reads');
        }
        seen.clockHeldByDialogue = clock === clockAtDialogue;
        seen.knightStillDuringDialogue = await knightTile(player);
        seen.saidBeforeClick = (await player.look(0)).chat.some(line => line.text === AFTER_CLICK);
        // The world tick the click closes the chatbox on, and the tick and cutscene clock the next step plays on
        let closedOn = -1;
        const closing = owner.interfaceState.closed.subscribe(() => {
            if (closedOn === -1) {
                closedOn = scene.world.currentTick;
            }
        });
        const overhead = owner.overhead.bind(owner);
        let saidOn: { tick: number; clock: number } | null = null;
        const saying = jest.spyOn(owner, 'overhead').mockImplementation((text: string) => {
            saidOn ??= { tick: scene.world.currentTick, clock };
            overhead(text);
        });
        await chat.click('Click here to continue');
        await step('Merlin is gone from the chatbox and the player says "Begone!"');
        closing.unsubscribe();
        saying.mockRestore();
        seen.afterClick = { closedOn, saidOn };
        seen.saidAfterClick = (await player.look(0)).chat.some(line => line.text === AFTER_CLICK);

        await untilClock(14, () => 'the knight runs back north; the table and the grail are gone');
        const after = await player.look(8);
        // The map has a table of the same kind of its own in the hall, so the tile is what counts
        seen.tableGone = !after.entities.some(
            entity => entity.type === 'object' && entity.id === TABLE && entity.at.x === 2756 && entity.at.y === 3501,
        );
        seen.grailGone = after.groundItems.length === 0;
        await untilClock(15, () => 'a lever stands west of the player');
        seen.lever = (await player.look(8)).entities.some(
            entity => entity.type === 'object' && entity.id === PARTY_LEVER && entity.at.x === LEVER_AT.x && entity.at.y === LEVER_AT.y,
        );
        await untilClock(
            17,
            () => 'the player pulls the lever, which swings; a wind strike flies from Merlin to the knight, who vanishes in a flash',
        );
        seen.knightGone = (await knightTile(player)) === null;
        await untilClock(19, () => 'the player is knocked a tile east, facing west, and the camera shakes');
        seen.knockedTo = { x: owner.position.x, y: owner.position.y };
        seen.clientKnockedTo = (await player.look(0)).self.position;
        for (let guard = 0; outcome === undefined && guard < 20; guard++) {
            await step('fading out and back in where the player started, with their own camera');
        }
        // Over in the tick it is light again, which the client is told with the next
        await step('light again');
        seen.outcome = outcome;
        seen.backAt = { x: owner.position.x, y: owner.position.y };
        seen.heldAfter = owner.lock.locked;
        seen.interfacesAfter = (await player.look(0)).interfaces.walkable;
        seen.doorAfter = await doorShown(player);

        await player.walkTo(START.x, START.y - 2);
        await time.advanceAll(4);
        seen.walksAfter = { x: owner.position.x, y: owner.position.y };
        frames.finish();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('holds the player for its length and lets go after', () => {
        expect(seen.heldAtStart).toBe(true);
        expect(seen.heldAfter).toBe(false);
        expect(seen.walksAfter).toEqual({ x: START.x, y: START.y - 2 });
    });

    it('brings actors on at their tick and walks them within their budget', () => {
        expect(seen.merlinOnStage).toBe(true);
        expect(seen.knightArrived).toEqual({ x: 2758, y: 3501 });
    });

    it("shows the player's own overhead line", () => {
        expect(seen.playerLine).toBe(true);
    });

    it('shows the shout and the swing', () => {
        const shouts = observed.filter(o => o.type === 'npc.chat').map(o => (o as { text?: unknown }).text);
        const swings = observed.filter(o => o.type === 'npc.animation').map(o => (o as { animation?: unknown }).animation);
        expect(shouts).toContain(SHOUT);
        expect(swings).toContain(SWING);
    });

    it('takes a door of the map away for the cutscene and puts it back after', () => {
        expect(seen.doorDuring).toBe(false);
        expect(seen.secondSeesDoor).toBe(true);
        expect(seen.doorAfter).toBe(true);
    });

    it('puts objects and items on the stage and takes them away', () => {
        expect(seen.table).toBe(true);
        expect(seen.grail).toBe(true);
        expect(seen.tableGone).toBe(true);
        expect(seen.grailGone).toBe(true);
        expect(seen.knightGone).toBe(true);
    });

    it('pulls a lever and knocks the player back along a line', () => {
        expect(seen.lever).toBe(true);
        expect(seen.knockedTo).toEqual(KNOCKED_TO);
        expect(seen.clientKnockedTo).toEqual(KNOCKED_TO);
    });

    it('stops its clock while a dialogue waits', () => {
        expect(seen.clockHeldByDialogue).toBe(true);
        expect(seen.knightStillDuringDialogue).toEqual({ x: 2758, y: 3501 });
    });

    it("plays the dialogue tick's later steps on the click's own tick, not a tick after", () => {
        expect(seen.saidBeforeClick).toBe(false);
        const { closedOn, saidOn } = seen.afterClick as { closedOn: number; saidOn: { tick: number; clock: number } | null };
        expect(closedOn).toBeGreaterThan(0);
        expect(saidOn).toEqual({ tick: closedOn, clock: 11 });
        expect(seen.saidAfterClick).toBe(true);
    });

    it('is seen by nobody else', () => {
        expect(seen.secondSeesKnight).toBe(false);
        expect(seen.secondSeesTable).toBe(false);
        expect(secondObserved.filter(o => o.type === 'npc.chat')).toEqual([]);
    });

    it('ends where the player started, with the fade gone', () => {
        expect(seen.outcome).toBe('finished');
        expect(seen.backAt).toEqual(START);
        expect(seen.interfacesAfter).toBeNull();
    });
});
