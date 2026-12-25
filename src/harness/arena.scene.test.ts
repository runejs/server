import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { fadeIn, fadeOut } from '@engine/interface/fade';
import { actionHookMap } from '@engine/plugins/loader';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { type Arena, type ArenaCloseReason, openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A quest fight in a private copy of Camelot's courtyard: talking to a knight fades the view out, opens an arena
 * around the player, spawns a Black Knight there for them alone and fades back in; the knight walks up and fights,
 * the player wins, and closing the arena brings the player back. A second player standing beside them sees none of
 * it. A teleport out closes an arena, and so does logging out, which saves the player where they stood before.
 */
describe('a quest arena', () => {
    const FIRST = { x: 2758, y: 3494 };
    const SECOND = { x: 2760, y: 3494 };
    const TRISTRAM_AT = { x: 2759, y: 3497 };
    const TRISTRAM = 243;
    const BLACK_KNIGHT = 178;
    const FIGHTER = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let arena: Arena | undefined;
    let knight: Npc | undefined;
    const overlays: Array<number | null> = [];
    const reasons: ArenaCloseReason[] = [];
    const heard = (arenaToWatch: Arena) => arenaToWatch.onClose(reason => reasons.push(reason));
    const seen: Record<string, unknown> = {};

    const npcIds = async (channel: PlayerChannel) =>
        (await channel.look(10)).entities.filter(entity => entity.type === 'npc').map(entity => entity.id);
    const playerNames = async (channel: PlayerChannel) =>
        (await channel.look(10)).entities.filter(entity => entity.type === 'player').map(entity => entity.name?.toLowerCase());

    /** How many things of the map the client has within twenty tiles, and how many of them lie outside these bounds. */
    const scenery = async ({ x, y, w, h }: Arena['bounds']): Promise<{ inside: number; beyond: number }> => {
        const objects = (await player.look(20)).entities.filter(entity => entity.type === 'object');
        const inside = objects.filter(({ at }) => at.x >= x && at.x < x + w && at.y >= y && at.y < y + h).length;
        return { inside, beyond: objects.length - inside };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        scene.placePlayer({ at: FIRST, skills: FIGHTER });
        scene.placeSecondPlayer({ at: SECOND });
        await scene.spawnNpc('rs:sir_tristram', TRISTRAM_AT, 'SOUTH');
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        const owner = scene.world.findPlayer(scene.username)!;

        const challenge: NpcInteractionActionHook = {
            type: 'npc_interaction',
            npcs: 'rs:sir_tristram',
            options: 'talk-to',
            walkTo: true,
            handler: async ({ player: challenged }) => {
                await fadeOut(challenged);
                arena = openArena(challenged, { around: challenged.position });
                const at = new Position(challenged.position.x + 3, challenged.position.y, challenged.position.level);
                knight = await activeWorld.spawnNpc('rs:black_knight', at, 'WEST', 0, arena.instance, { respawn: false });
                await fadeIn(challenged);
                turnOn(knight, challenged);
            },
        };
        actionHookMap.npc_interaction!.push(challenge);

        seen.beforeBySecond = await playerNames(second);
        const tristram = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.id === TRISTRAM)!;
        await player.click(tristram.ref, 'Talk-to');
        for (let tick = 0; tick < 14; tick++) {
            await time.advanceAll(1);
            overlays.push((await player.look(0)).interfaces.walkable);
        }

        seen.npcsInArena = await npcIds(player);
        seen.sceneryInArena = await scenery(arena!.bounds);
        seen.playersInArena = await playerNames(player);
        seen.npcsBySecond = await npcIds(second);
        seen.playersBySecond = await playerNames(second);
        seen.positionInArena = owner.position.copy();

        let hitByKnight = false;
        for (let tick = 0; tick < 150 && knight?.exists; tick++) {
            const [toPlayer] = await time.advanceAll(1);
            hitByKnight ||= toPlayer.some(observation => observation.type === 'self.hit');
        }
        seen.hitByKnight = hitByKnight;
        seen.knightGone = !knight?.exists;
        await time.advanceAll(30);
        seen.knightBack = activeWorld.npcList.some(npc => npc && npc.id === BLACK_KNIGHT && npc.instanceId === arena?.instance.instanceId);

        heard(arena!);
        arena!.close();
        await time.advanceAll(4);
        seen.arenaOpenAfterClose = arena!.open;
        seen.backAt = { x: owner.position.x, y: owner.position.y };
        seen.inGlobal = owner.instance === activeWorld.globalInstance;
        seen.npcsAfter = await npcIds(player);
        seen.sceneryAfter = await scenery(arena!.bounds);
        seen.secondSeesFirstAgain = await playerNames(second);

        // Two players, each in an arena of their own at the same place
        const other = scene.world.findPlayer(scene.secondUsername)!;
        const mine = openArena(owner, { around: owner.position });
        const theirs = openArena(other, { around: owner.position });
        await time.advanceAll(3);
        seen.firstSeesInTwoArenas = await playerNames(player);
        seen.secondSeesInTwoArenas = await playerNames(second);
        mine.close();
        theirs.close();
        await time.advanceAll(3);

        // A one-chunk arena, walked out of
        const small = openArena(owner, { around: owner.position, radiusChunks: 0 });
        heard(small);
        await time.advanceAll(2);
        const walkStart = owner.position.copy();
        await player.walkTo(walkStart.x, walkStart.y - 9);
        await time.advanceAll(12);
        seen.walkedOutClosed = !small.open && owner.instance === activeWorld.globalInstance;
        seen.walkedOutStays = owner.position.y < walkStart.y - 4;

        // A sealed one-chunk arena, which the same walk cannot leave
        const sealed = openArena(owner, { around: owner.position, radiusChunks: 0, sealed: true });
        await time.advanceAll(2);
        const sealedStart = owner.position.copy();
        await player.walkTo(sealedStart.x, sealedStart.y + 9);
        await time.advanceAll(14);
        seen.sealedStillOpen = sealed.open;
        // Walking north, the player is held on the arena's last row rather than stopped short by a wall
        seen.sealedInside = owner.position.y === sealed.bounds.y + sealed.bounds.h - 1;
        sealed.close();
        await time.advanceAll(2);

        // A death in an arena closes it as a death, and the player comes back in Lumbridge
        const deadly = openArena(owner, { around: owner.position });
        heard(deadly);
        await time.advanceAll(2);
        queueHit(owner, { source: null, damage: 200, kind: 'hit', delay: 0 });
        await time.advanceAll(14);
        seen.diedOut = !deadly.open;
        seen.respawnedAt = { x: owner.position.x, y: owner.position.y };
        seen.deadlyOpenedAt = { x: deadly.returnPosition.x, y: deadly.returnPosition.y };

        await player.walkTo(owner.position.x, owner.position.y);
        const teleported = openArena(owner, { around: owner.position });
        heard(teleported);
        await time.advanceAll(2);
        owner.teleport(new Position(2757, 3478, 0));
        await time.advanceAll(3);
        seen.teleportClosed = !teleported.open && owner.arena === null && owner.instance === activeWorld.globalInstance;

        const before = owner.position.copy();
        heard(openArena(owner, { around: new Position(before.x, before.y + 2, 0) }));
        await time.advanceAll(2);
        owner.logout();
        seen.savedAt = { x: owner.position.x, y: owner.position.y };
        seen.startedAt = { x: before.x, y: before.y };
    }, 300_000);

    afterAll(async () => {
        actionHookMap.npc_interaction = actionHookMap.npc_interaction!.filter(
            hook => (hook as NpcInteractionActionHook).npcs !== 'rs:sir_tristram',
        );
        await scene.destroy();
    });

    it('ends where it was cut out: nothing of the world is seen beyond it, and all of it again afterwards', () => {
        const inArena = seen.sceneryInArena as { inside: number; beyond: number };
        const after = seen.sceneryAfter as { inside: number; beyond: number };
        expect(inArena.inside).toBeGreaterThan(0);
        expect(inArena.beyond).toBe(0);
        expect(after.beyond).toBeGreaterThan(0);
        expect(after.inside).toBeGreaterThanOrEqual(inArena.inside);
    });

    it('fades the view out to black and back in', () => {
        expect(overlays).toContain(317);
        expect(overlays[overlays.length - 1]).toBeNull();
    });

    it("shows the player only the arena's own NPCs", () => {
        expect(seen.npcsInArena).toContain(BLACK_KNIGHT);
        expect(seen.npcsInArena).not.toContain(TRISTRAM);
        expect(seen.playersInArena).not.toContain(scene.secondUsername);
    });

    it('keeps the player and the knight from the player beside them', () => {
        expect(seen.beforeBySecond).toContain(scene.username);
        expect(seen.npcsBySecond).not.toContain(BLACK_KNIGHT);
        expect(seen.npcsBySecond).toContain(TRISTRAM);
        expect(seen.playersBySecond).not.toContain(scene.username);
    });

    it('lets the knight walk up and fight on the real collision', () => {
        expect(seen.hitByKnight).toBe(true);
    });

    it('lets the player win, and the knight stays dead', () => {
        expect(seen.knightGone).toBe(true);
        expect(seen.knightBack).toBe(false);
    });

    it('brings the player back to the shared world where they started', () => {
        expect(seen.arenaOpenAfterClose).toBe(false);
        expect(seen.inGlobal).toBe(true);
        const opened = seen.positionInArena as Position;
        expect(seen.backAt).toEqual({ x: opened.x, y: opened.y });
        expect(seen.npcsAfter).toContain(TRISTRAM);
        expect(seen.secondSeesFirstAgain).toContain(scene.username);
    });

    it('keeps two players in arenas of their own at the same place apart', () => {
        expect(seen.firstSeesInTwoArenas).not.toContain(scene.secondUsername);
        expect(seen.secondSeesInTwoArenas).not.toContain(scene.username);
    });

    it('closes when the player walks out of its chunks, leaving them where they walked', () => {
        expect(seen.walkedOutClosed).toBe(true);
        expect(seen.walkedOutStays).toBe(true);
    });

    it('keeps a sealed arena shut to a player walking out', () => {
        expect(seen.sealedStillOpen).toBe(true);
        expect(seen.sealedInside).toBe(true);
    });

    it('closes as a death when the player dies in it, bringing them back where it opened', () => {
        expect(seen.diedOut).toBe(true);
        expect(seen.respawnedAt).toEqual(seen.deadlyOpenedAt);
    });

    it('says why each arena closed', () => {
        expect(reasons).toEqual(['closed', 'walked-out', 'death', 'teleport', 'logout']);
    });

    it('closes when the player teleports out', () => {
        expect(seen.teleportClosed).toBe(true);
    });

    it('saves a player who logs out in an arena where they stood before it', () => {
        expect(seen.savedAt).toEqual(seen.startedAt);
    });
});
