import { newPlayerKit } from '@engine/config/config-handler';
import { tutorialStep } from '@plugins/tutorial-island/progress';
import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Tutorial Island's first room (plans: review/tutorial-island.md C1, C2, C4, C5), and who is sent there: only a
 * character made while the tutorial is on.
 */
const LOGOUT_TAB = 10;
const SETTINGS_TAB = 11;
const INSTRUCTIONS = 372;
const SCROLLING_INSTRUCTIONS = 421;
const PROGRESS_BAR = 371;

const boot = async (seed: number, tutorialOn: boolean, newPlayer: boolean) => {
    const scene = await Scene.create({ seed });
    serverConfig.newPlayerStart = tutorialOn ? 'tutorial' : 'demo';
    // Where the world has him: a scene leaves its spawns out
    await scene.spawnNpc('rs:runescape_guide', { x: 3094, y: 3107 }, 'SOUTH');
    scene.placePlayer(newPlayer ? { newPlayer: true } : { at: { x: 3222, y: 3218 } });
    const { player, time } = await scene.begin();
    await time.advance(2);
    return { scene, player, time, self: scene.world.findPlayer(scene.username)! };
};

describe("Tutorial Island: the RuneScape Guide's house", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const instructions = async (): Promise<string> =>
        ((await player.interfaces()).widgets.dialogue ?? [])
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text)
            .join(' ');
    const talkToGuide = async (): Promise<string> => {
        const guide = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'RuneScape Guide')!;
        await clickInView(player, time, guide.ref, 'Talk-to');
        return talkThrough(player, time, [], 80);
    };
    const openDoor = async (): Promise<string> => {
        const door = (await player.look(12)).entities.find(
            entity => entity.type === 'object' && entity.name === 'Door' && entity.at.x === 3098 && entity.at.y === 3107,
        )!;
        await clickInView(player, time, door.ref, 'Open');
        return talkThrough(player, time, [], 8);
    };

    beforeAll(async () => {
        ({ scene, player, time } = await boot(87, true, true));
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts a new character in the house with nothing, designing how they look, with one tab', async () => {
        expect([self().position.x, self().position.y]).toEqual([3094, 3106]);
        expect([...self().inventory.items, ...self().equipment.items, ...self().bank.items].filter(Boolean)).toEqual([]);
        const { interfaces } = await player.interfaces();
        expect(interfaces.screen).toBe(269);
        expect(interfaces.tabs.map((widget, tab) => (widget === -1 ? -1 : tab)).filter(tab => tab !== -1)).toEqual([LOGOUT_TAB]);
        // Already up behind the design screen, as on film
        expect(interfaces.dialogue).toBe(INSTRUCTIONS);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        expect((await player.interfaces()).interfaces.dialogue).toBe(INSTRUCTIONS);
        expect(await instructions()).toContain('RuneScape Guide in this room. He is indicated by a flashing');
        expect(self().interfaceState.screenOverlayWidget).toBe(PROGRESS_BAR);
    });

    it('keeps the door shut until the Guide has been spoken to', async () => {
        expect(await openDoor()).toContain(
            "You need to talk to the 'RuneScape Guide' before you are allowed to proceed through this door.",
        );
        expect(self().position.x).toBeLessThan(3098);
        expect(await instructions()).toContain('Getting started');
    });

    it('has the Guide welcome the player and teach the settings tab', async () => {
        const said = await talkToGuide();
        expect(said).toContain('My job is to welcome all new visitors. So welcome!');
        expect(said).toContain('You will notice a flashing icon of a spanner');
        expect(await instructions()).toContain('Please click on the flashing spanner icon');
        expect((await player.interfaces()).interfaces.tabs[SETTINGS_TAB]).not.toBe(-1);
        await player.openTab(SETTINGS_TAB);
        // The client tells of the click as it redraws the tabs, a tick or two on
        await time.advance(4);
        expect((await player.interfaces()).interfaces.dialogue).toBe(SCROLLING_INSTRUCTIONS);
        expect(await instructions()).toContain('On the side panel, you can now see a variety of options');
    });

    it('has him send the player to the door, which now opens', async () => {
        const said = await talkToGuide();
        expect(said).toContain("I'm glad you're making progress!");
        expect(said).toContain('speak to your first instructor!');
        expect(await instructions()).toContain('Interacting with scenery');
        await openDoor();
        await time.advance(3);
        expect(self().position.x).toBeGreaterThanOrEqual(3098);
        expect(await instructions()).toContain('Talk to the Survival Expert by');
    });

    it('comes back from under a level-up message, which "Click here to continue" takes away', async () => {
        self().skills.showLevelUpDialogue('fishing', 2);
        await time.advance(2);
        expect(await instructions()).toContain('Your fishing level is now 2.');
        const next = ((await player.interfaces()).widgets.dialogue ?? []).find(widget => widget.text === 'Click here to continue')!;
        await player.click(next.ref);
        await time.advance(2);
        expect(await instructions()).toContain('Moving around');
        expect(await instructions()).not.toContain('fishing level');
    });

    it('takes the player up where they left off when they log in again', async () => {
        await scene.relog(time);
        expect(await instructions()).toContain('Moving around');
        expect((await player.interfaces()).interfaces.screen).toBeNull();
    });
});

describe('who Tutorial Island is for', () => {
    it('leaves a character made at the demo start where they were, as they were, once new ones start on the island', async () => {
        const { scene, player, time } = await boot(89, false, true);
        const self = () => scene.world.findPlayer(scene.username)!;
        const character = () => ({
            at: [self().position.x, self().position.y],
            // An empty slot is undefined until the first save, and null after it
            held: self().inventory.items.map(item => item ?? null),
            worn: self().equipment.items.map(item => item ?? null),
            bank: self().bank.items.filter(Boolean),
            exp: self().skills.values.map(({ exp }) => exp),
        });
        try {
            self().interfaceState.closeAllSlots();
            const { x, y } = newPlayerKit.position!;
            await player.walkTo(x + 2, y);
            await time.advance(6);
            const before = structuredClone(character());
            expect(before.at).not.toEqual([x, y]);
            expect(before.bank.length).toBeGreaterThan(0);

            serverConfig.newPlayerStart = 'tutorial';
            await scene.relog(time);

            expect(character()).toEqual(before);
            expect(tutorialStep(self())).toBeUndefined();
            const { interfaces } = await player.interfaces();
            expect([interfaces.screen, interfaces.dialogue]).toEqual([null, null]);
            expect(self().interfaceState.screenOverlayWidget).toBeNull();
            expect(interfaces.tabs.filter(widget => widget !== -1).length).toBeGreaterThan(10);
            // Nor does the island's limit on what is learnt hold for them
            self().skills.addExp('fishing', 5000);
            expect(self().skills.getLevelForExp(self().skills.fishing.exp)).toBeGreaterThan(3);
        } finally {
            await scene.destroy();
            serverConfig.newPlayerStart = 'demo';
        }
    }, 240_000);

    it.each([
        ['leaves an older character alone when it is on', true, false],
        ['sends a new character where new-player.json says when it is off', false, true],
    ])(
        '%s',
        async (_, tutorialOn, newPlayer) => {
            const { scene, player, self } = await boot(88, tutorialOn, newPlayer);
            try {
                const start = newPlayer ? newPlayerKit.position! : { x: 3222, y: 3218 };
                expect([self.position.x, self.position.y]).toEqual([start.x, start.y]);
                const { interfaces } = await player.interfaces();
                expect(interfaces.tabs.filter(widget => widget !== -1).length).toBeGreaterThan(10);
                expect(interfaces.dialogue).not.toBe(INSTRUCTIONS);
            } finally {
                await scene.destroy();
                serverConfig.newPlayerStart = 'demo';
            }
        },
        240_000,
    );
});
