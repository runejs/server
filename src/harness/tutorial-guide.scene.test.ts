import { newPlayerKit } from '@engine/config/config-handler';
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

const boot = async (seed: number, tutorialOn: boolean, newPlayer: boolean) => {
    const scene = await Scene.create({ seed });
    serverConfig.newPlayerStart = tutorialOn ? 'tutorial' : 'demo';
    // Where Lost City has him; the world's own spawns still have him in Lumbridge (cache-data's to move)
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

    it('starts a new character in the house with nothing, designing how they look, with two tabs', async () => {
        expect([self().position.x, self().position.y]).toEqual([3094, 3106]);
        expect([...self().inventory.items, ...self().equipment.items, ...self().bank.items].filter(Boolean)).toEqual([]);
        const { interfaces } = await player.interfaces();
        expect(interfaces.screen).toBe(269);
        expect(interfaces.tabs.map((widget, tab) => (widget === -1 ? -1 : tab)).filter(tab => tab !== -1)).toEqual([
            LOGOUT_TAB,
            SETTINGS_TAB,
        ]);
        self().interfaceState.closeAllSlots();
        await time.advance(2);
        expect((await player.interfaces()).interfaces.dialogue).toBe(INSTRUCTIONS);
        expect(await instructions()).toContain("on the 'RuneScape Guide' in this room.");
    });

    it('keeps the door shut until the Guide has been spoken to', async () => {
        expect(await openDoor()).toContain(
            "You need to talk to the 'RuneScape Guide' before you are allowed to proceed through this door.",
        );
        expect(self().position.x).toBeLessThan(3098);
        expect(await instructions()).toContain('Getting started');
    });

    it('has the Guide welcome the player and send them to the door, which now opens', async () => {
        const guide = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'RuneScape Guide')!;
        await clickInView(player, time, guide.ref, 'Talk-to');
        const said = await talkThrough(player, time, [], 60);
        expect(said).toContain('My job is to welcome all new visitors. So welcome!');
        expect(said).toContain('speak to your first instructor!');
        expect(await instructions()).toContain('Interacting with scenery');
        await openDoor();
        await time.advance(3);
        expect(self().position.x).toBeGreaterThanOrEqual(3098);
        expect(await instructions()).toContain('Talk to the survival expert by the pond');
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
