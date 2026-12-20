import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { findNpc } from '@engine/config/config-handler';
import type { UnhandledEntry } from '@engine/action/unhandled';
import { handleAdminRequest } from '@server/admin/admin-server';

/**
 * An NPC spawned into one player's personal instance is that player's alone: the owner sees it, talks to it and
 * hears it, another player standing beside them sees nothing, and it leaves when its owner logs out.
 */
describe('an NPC for one player', () => {
    const FIRST = { x: 3222, y: 3218 };
    const SECOND = { x: 3224, y: 3218 };
    const KNIGHT_AT = new Position(3223, 3220, 0);
    // NPCs by key: their numbers are the registry's, never the test's (the NPC id shuffle test).
    const KNIGHT = () => findNpc('rs:sir_tristram').gameId;
    const SHOUT = 'Only you can hear me.';

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let ownerSees: boolean;
    let otherSees: boolean;
    let ownerTruthKnows: boolean;
    let otherTruthKnows: boolean;
    let ownerHeard: string[];
    let otherHeard: string[];
    let talk: string[];
    let presentAfterLogout: boolean;

    const seesKnight = async (channel: PlayerChannel) =>
        (await channel.look(8)).entities.some(entity => entity.type === 'npc' && entity.id === KNIGHT());
    const overheads = (observations: Observation[]) =>
        observations.filter(o => o.type === 'npc.chat').map(o => String((o as { text?: unknown }).text));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({ at: FIRST });
        scene.placeSecondPlayer({ at: SECOND });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;

        const owner = scene.world.findPlayer(scene.username)!;
        const knight = await scene.world.spawnNpc('rs:sir_tristram', KNIGHT_AT, 'SOUTH', 0, owner.personalInstance, { respawn: false });
        await time.advanceAll(2);

        ownerSees = await seesKnight(player);
        otherSees = await seesKnight(second);
        ownerTruthKnows = scene.truthOf(scene.username).npcs.some(npc => npc.key === 'rs:sir_tristram');
        otherTruthKnows = scene.truthOf(scene.secondUsername).npcs.some(npc => npc.key === 'rs:sir_tristram');

        knight.say(SHOUT);
        const [toOwner, toOther] = await time.advanceAll(2);
        ownerHeard = overheads(toOwner);
        otherHeard = overheads(toOther);

        const ref = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.id === KNIGHT())!.ref;
        await player.click(ref, 'Talk-to');
        talk = (await time.advance(4)).observations
            .filter(o => o.type === 'message.ReceiveChatboxMessage')
            .map(o => String((o as { message?: unknown }).message));

        owner.logout();
        await time.advanceAll(2);
        presentAfterLogout = scene.world.npcList.some(npc => npc && npc.uuid === knight.uuid);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is seen by its owner', () => {
        expect(ownerSees).toBe(true);
        expect(ownerTruthKnows).toBe(true);
    });

    it('is not seen by another player beside them', () => {
        expect(otherSees).toBe(false);
        expect(otherTruthKnows).toBe(false);
    });

    it('speaks to its owner alone', () => {
        expect(ownerHeard).toContain(SHOUT);
        expect(otherHeard).not.toContain(SHOUT);
    });

    it('answers its owner as the NPC its config key names', async () => {
        // No plugin talks for Sir Tristram (Gawain is in a quest's cast): the game's answer for an option with no
        // script, and the catalogue records it against Sir Tristram's key
        expect(talk).toContain('Nothing interesting happens.');
        const catalogue = (await handleAdminRequest({ op: 'unhandled_actions' })) as UnhandledEntry[];
        expect(catalogue).toEqual(
            expect.arrayContaining([expect.objectContaining({ kind: 'npc', target: 'rs:sir_tristram', option: 'talk-to' })]),
        );
    });

    it('leaves when its owner logs out', () => {
        expect(presentAfterLogout).toBe(false);
    });
});
