import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';

/**
 * The quest journal as the client draws it: every line must fit its widget, or the client clips both ends,
 * since the lines are centred. The quest is put at its longest-text stage first.
 */
describe("reading the Cook's Assistant journal", () => {
    const SEED = 19;
    const QUEST_TAB = 2;
    const QUEST_ENTRY = "Cook's Assistant";

    let scene: Scene;
    let player: PlayerChannel;
    let lines: WidgetView[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        player = begun.player;
        scene.world.findPlayer(scene.username)!.setQuestProgress('rs:cooks_assistant', 50);
        await begun.time.advance(1);

        await player.openTab(QUEST_TAB);
        await begun.time.advance(1);
        const tab = await player.interfaces();
        const entry = (tab.widgets.tabArea ?? []).find(widget => widget.text === QUEST_ENTRY);
        await player.click(entry!.ref);
        await begun.time.advance(2);
        const journal = await player.interfaces();
        lines = (journal.widgets.screen ?? []).filter(widget => widget.text && widget.visible && widget.textWidth !== undefined);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows the started-quest text', () => {
        expect(lines.map(line => line.text).join(' ')).toContain("It's the Duke of Lumbridge's birthday");
    });

    it('fits every line inside its widget', () => {
        const clipped = lines.filter(line => line.textWidth! > line.width);
        expect(clipped.map(line => line.text)).toEqual([]);
    });
});
