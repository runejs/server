import { findItem, widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The promises mod's level lamp, a test tool for the level-up jingles: rubbed, it opens the game's skill choice
 * (interface 134). Confirm with nothing picked says so; picking Attack at level 4 lights its button, and Confirm gives
 * exactly the experience for level 5 through the experience path, so the level-up message and Attack's unlock jingle
 * (30, advance_attack2) play. The lamp is not used up. A skill already at 99 gets nothing.
 */
describe('the level lamp', () => {
    const INVENTORY_TAB = 3;
    const ADVANCE_ATTACK_2 = 30;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const chat: string[] = [];
    const jingles: number[] = [];

    const owner = () => scene.world.findPlayer(scene.username)!;
    const advance = async (ticks: number) => {
        const { observations } = await time.advance(ticks);
        chat.push(
            ...observations
                .filter((o: Observation) => o.type === 'message.ReceiveChatboxMessage')
                .map(o => String((o as { message?: unknown }).message)),
        );
    };
    const screen = () =>
        widgets.skillChoice as { widgetId: number; selectionVarp: number; confirm: number; skills: { skill: string; button: number }[] };
    const button = (child: number) => `widget:${(screen().widgetId << 16) | child}`;
    const skillButton = (skill: string) => button(screen().skills.find(entry => entry.skill === skill)!.button);
    const lamps = (actor: Player) => actor.inventory.items.filter(item => item?.itemId === findItem('promises:level_lamp')!.gameId).length;
    // A click on a widget leaves the client in its next loops, so the server answers it a tick later: two ticks pass
    // before what it did can be seen
    const CLICK_TICKS = 2;
    const rub = async () => {
        await player.click('item:0', 'Rub');
        await advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 76 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 4, cooking: 99 },
            inventory: [findItem('promises:level_lamp')!.gameId],
        });
        ({ player, time } = await scene.begin());
        const actor = owner();
        const playQuickSong = actor.outgoingPackets.playQuickSong.bind(actor.outgoingPackets);
        actor.outgoingPackets.playQuickSong = (id: number, lengthMs: number) => {
            jingles.push(id);
            playQuickSong(id, lengthMs);
        };
        await player.openTab(INVENTORY_TAB);
        await advance(2);

        await rub();
        seen.screenOpened = (await player.look(0)).interfaces.screen;
        seen.attackExpBefore = actor.skills.get('attack').exp;

        chat.length = 0;
        await player.click(button(screen().confirm));
        await advance(CLICK_TICKS);
        seen.confirmWithoutChoice = [...chat];
        seen.stillOpen = (await player.look(0)).interfaces.screen;

        await player.click(skillButton('attack'));
        await advance(CLICK_TICKS);
        seen.highlight = (await player.varp(screen().selectionVarp)).value;

        chat.length = 0;
        await player.click(button(screen().confirm));
        await advance(4);
        seen.closed = (await player.look(0)).interfaces.screen;
        seen.attackLevel = actor.skills.getLevelForExp(actor.skills.get('attack').exp);
        seen.attackExp = actor.skills.get('attack').exp;
        seen.expForFive = actor.skills.getExpForLevel(5);
        seen.levelUpChat = [...chat];
        seen.jingles = [...jingles];
        seen.lampsAfter = lamps(actor);

        // At 99: nothing given, and told why. The level-up dialogue is put away first
        actor.interfaceState.closeAllSlots();
        await advance(2);
        await rub();
        await player.click(skillButton('cooking'));
        await advance(CLICK_TICKS);
        chat.length = 0;
        const cookingBefore = actor.skills.get('cooking').exp;
        await player.click(button(screen().confirm));
        await advance(3);
        seen.cookingChat = [...chat];
        seen.cookingGained = actor.skills.get('cooking').exp - cookingBefore;
        seen.lampsAtTheEnd = lamps(actor);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('opens the skill choice when rubbed', () => {
        expect(seen.screenOpened).toBe(134);
    });

    it('asks for a skill when Confirm is pressed with none picked', () => {
        expect(seen.confirmWithoutChoice).toContain('You need to choose which skill you wish to be advanced.');
        expect(seen.stillOpen).toBe(134);
    });

    it("lights the picked skill's button", () => {
        expect(seen.highlight).toBe(1);
    });

    it('gives exactly the experience for the next level, through the level-up path', () => {
        expect(seen.closed).toBeNull();
        expect(seen.attackLevel).toBe(5);
        expect(seen.attackExp).toBe(seen.expForFive);
        expect((seen.levelUpChat as string[]).some(line => line.includes('attack level'))).toBe(true);
        expect(seen.jingles).toContain(ADVANCE_ATTACK_2);
    });

    it('is not used up', () => {
        expect(seen.lampsAfter).toBe(1);
        expect(seen.lampsAtTheEnd).toBe(1);
    });

    it('gives nothing to a skill at 99, and says so', () => {
        expect(seen.cookingChat).toContain('Your cooking level is already 99.');
        expect(seen.cookingGained).toBe(0);
    });
});
