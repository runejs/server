import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { useDynamicItems } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A quest item a staged beat brings in is sent only to the players it is staged for. Another player who comes to hold
 * one mid-session (it was dropped, they picked it up) is sent it then: before, their client has no definition and
 * shows it as "null"; once it is in their inventory, it is named and drawn as itself.
 */
describe('a staged quest item picked up by a player it was not staged for', () => {
    const AT = { x: 3222, y: 3218 };
    const BELL = {
        key: 'dq:harness/staged_bell',
        clone: 'rs:pot',
        name: 'Goat bell',
        examine: 'It clanks.',
        options: [null, null, null, null, 'Drop'],
    };

    let ledgerDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let id: number;
    let onTheGround: string | null | undefined;
    let held: (string | null)[];

    beforeAll(async () => {
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
        scene = await Scene.create({ seed: 23 });
        // Staged for someone else: this player's client is not sent it at login
        id = useDynamicItems(join(ledgerDir, 'ids.json')).declare(BELL, false, ['someone_else']).item!.gameId;
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(6);

        scene.world.globalInstance.spawnWorldItem({ itemId: id, amount: 1 }, new Position(AT.x + 1, AT.y, 0));
        await time.advance(2);
        const bell = (await player.look()).groundItems.find(item => item.id === id)!;
        onTheGround = bell?.name;
        await player.click(bell.ref, 'Take');
        await time.advance(4);
        held = (await player.look()).inventory.filter(item => item.id === id).map(item => item.name);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        rmSync(ledgerDir, { recursive: true, force: true });
    });

    it('is unknown to the client while it is not theirs', () => {
        expect(onTheGround).toBe('null');
    });

    it('is sent the moment they hold it, and drawn as itself', () => {
        expect(held).toEqual(['Goat bell']);
    });
});
