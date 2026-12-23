import { findItem } from '@engine/config/config-handler';
import { Scene } from './scene';
import { dialogueLine } from './talk';

/**
 * A player who walks off once Fred has their last balls of wool, before his last line, has still finished the quest:
 * he used to keep the wool and ask for as much again.
 */
it('Sheep Shearer is done once Fred has the last of the wool', async () => {
    const QUEST = 'rs:sheep_shearer';
    const FIFTEEN_GIVEN = 16;
    const scene = await Scene.create({ seed: 95, leaveOutNpcSpawns: [] });
    const wool = findItem('rs:ball_of_wool')!.gameId;
    scene.placePlayer({ at: { x: 3190, y: 3272 }, inventory: Array(5).fill(wool), quests: { [QUEST]: FIFTEEN_GIVEN } });
    const { player, time } = await scene.begin();
    const server = scene.world.findPlayer(scene.username)!;
    const fred = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Fred the Farmer')!;
    await player.click(fred.ref, 'Talk-to');
    let handed = false;
    let previous = '';
    for (let tick = 0; tick < 60 && !handed; tick++) {
        await time.advance(1);
        const interfaces = await player.interfaces();
        handed = dialogueLine(interfaces, "That's the last of them.") !== undefined;
        // A box is clickable once the client has drawn it, so only one that stood over a tick
        const shown = JSON.stringify([interfaces.widgets.dialogue, interfaces.widgets.chatbox]);
        const next = dialogueLine(interfaces, 'Click here to continue');
        if (!handed && next && shown === previous) {
            await player.click(next.ref);
            previous = '';
        } else {
            previous = shown;
        }
    }
    const left = server.inventory.amount(wool);
    await player.walkTo(3192, 3272);
    await time.advance(4);
    const { complete } = server.getQuest(QUEST);
    await scene.destroy();
    expect({ handed, left, complete }).toEqual({ handed: true, left: 0, complete: true });
}, 240_000);
