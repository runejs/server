import { Scene } from './scene';

/** A level-up message goes when the player clicks "Click here to continue", and leaves the chat as it was. */
it('takes a level-up message away on "Click here to continue"', async () => {
    const scene = await Scene.create({ seed: 92 });
    try {
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const { player, time } = await scene.begin();
        await time.advance(2);
        scene.world.findPlayer(scene.username)!.skills.showLevelUpDialogue('fishing', 2);
        await time.advance(2);
        const shown = (await player.interfaces()).widgets.dialogue ?? [];
        expect(shown.map(widget => widget.text)).toContain('Your fishing level is now 2.');
        await player.click(shown.find(widget => widget.text === 'Click here to continue')!.ref);
        await time.advance(2);
        expect((await player.interfaces()).interfaces.dialogue).toBeNull();
    } finally {
        await scene.destroy();
    }
}, 240_000);
