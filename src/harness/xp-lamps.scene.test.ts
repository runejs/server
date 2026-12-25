import { findItem, widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The game's experience lamps, rubbed through the client. Each opens the skill choice (interface 134) and is used up
 * on Confirm:
 * - the genie's lamp (2528) gives 10 x the skill's level, with the found_gem sound and "Your wish has been granted!";
 * - the antique lamps give their quest's fixed amount to a skill at their level or higher, and refuse one below it,
 *   leaving nothing picked: One Small Favour's (4447) 10,000 from 30, A Tail of Two Cats' (6543) 2,500 from 30,
 *   Recipe for Disaster's (7498) 20,000 from 50.
 */
describe('the experience lamps', () => {
    const INVENTORY_TAB = 3;
    const FOUND_GEM = 2655;
    const LAMPS = ['rs:lamp', 'rs:antique_lamp', 'rs:antique_lamp:6543', 'rs:antique_lamp:7498'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const chat: string[] = [];
    const sounds: number[] = [];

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
    const held = (actor: Player, key: string) => actor.inventory.items.filter(item => item?.itemId === findItem(key)!.gameId).length;
    const exp = (skill: SkillName) => owner().skills.get(skill).exp;
    /** What the client's chatbox shows, as the player would read it. */
    const chatboxText = async () =>
        ((await player.interfaces()).widgets.chatbox ?? [])
            .map(widget => widget.text)
            .filter(Boolean)
            .join(' | ');
    // A click on a widget leaves the client in its next loops, so the server answers it a tick later
    const CLICK_TICKS = 2;
    const click = async (ref: string) => {
        await player.click(ref);
        await advance(CLICK_TICKS);
    };

    /** Rubs the lamp in a slot, picks each skill in turn (noting the varp after each), and confirms. */
    const useLamp = async (slot: number, picks: SkillName[], record: string) => {
        owner().interfaceState.closeAllSlots();
        await advance(2);
        await player.click(`item:${slot}`, 'Rub');
        await advance(2);
        const result: Record<string, unknown> = { opened: (await player.look(0)).interfaces.screen, picks: [] };
        for (const skill of picks) {
            chat.length = 0;
            await click(skillButton(skill));
            (result.picks as unknown[]).push({ skill, said: [...chat], varp: (await player.varp(screen().selectionVarp)).value });
        }
        const before = exp(picks[picks.length - 1]);
        sounds.length = 0;
        await click(button(screen().confirm));
        await advance(2);
        result.gained = exp(picks[picks.length - 1]) - before;
        result.sounds = [...sounds];
        result.closed = (await player.look(0)).interfaces.screen;
        result.chatbox = await chatboxText();
        result.left = held(owner(), LAMPS[slot]);
        seen[record] = result;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { attack: 21, mining: 49, cooking: 60, fishing: 30, hitpoints: 10 },
            inventory: LAMPS.map(key => findItem(key)!.gameId),
        });
        ({ player, time } = await scene.begin());
        const actor = owner();
        const playSound = actor.outgoingPackets.playSound.bind(actor.outgoingPackets);
        actor.outgoingPackets.playSound = (id: number, volume: number, delay?: number) => {
            sounds.push(id);
            playSound(id, volume, delay);
        };
        await player.openTab(INVENTORY_TAB);
        await advance(2);

        await useLamp(0, ['herblore', 'runecrafting', 'attack'], 'genie');
        await useLamp(3, ['mining', 'cooking'], 'recipeForDisaster');
        await useLamp(1, ['fishing'], 'oneSmallFavour');
        await useLamp(2, ['hitpoints', 'fishing'], 'twoCats');
        for (const [quest, skill] of [
            ['rs:rune_mysteries', 'runecrafting'],
            ['rs:druidic_ritual', 'herblore'],
        ] as const) {
            owner().inventory.clear();
            owner().giveItem(findItem('rs:lamp')!.gameId);
            owner().setQuestProgress(quest, 'complete');
            await advance(3);
            await useLamp(0, [skill], quest);
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("the genie's lamp gives 10 x the level, with its sound and words, and is used up", () => {
        expect(seen.genie).toMatchObject({ opened: 134, gained: 210, closed: null, left: 0 });
        expect((seen.genie as { sounds: number[] }).sounds).toContain(FOUND_GEM);
        expect((seen.genie as { chatbox: string }).chatbox).toContain('Your wish has been granted!');
        expect((seen.genie as { chatbox: string }).chatbox).toContain('You have been awarded 210 Attack experience!');
    });

    it("the genie's lamp keeps Herblore and Runecraft for those who have done their quests", () => {
        const used = seen.genie as { picks: { said: string[]; varp: number }[] };
        expect(used.picks.slice(0, 2)).toEqual([
            { skill: 'herblore', said: ['You need to complete the Druidic Ritual quest to choose that option.'], varp: 0 },
            { skill: 'runecrafting', said: ['You need to complete the Rune Mysteries quest to choose that option.'], varp: 0 },
        ]);
        // Runecraft from level 1, Herblore from the 3 that its quest gives
        expect(seen['rs:rune_mysteries']).toMatchObject({ gained: 10, left: 0 });
        expect(seen['rs:druidic_ritual']).toMatchObject({ gained: 30, left: 0 });
    });

    it("Recipe for Disaster's lamp refuses a skill below 50, then gives 20,000 to one above", () => {
        const used = seen.recipeForDisaster as { picks: { said: string[]; varp: number }[] };
        expect(used.picks[0].said).toContain('This lamp can only advance a skill of level 50 or higher.');
        expect(used.picks[0].varp).toBe(0);
        expect(used.picks[1].varp).toBeGreaterThan(0);
        expect(used).toMatchObject({ opened: 134, gained: 20000, closed: null, left: 0 });
        expect((used as unknown as { chatbox: string }).chatbox).toContain('You have been awarded 20000 Cooking experience!');
    });

    it("One Small Favour's lamp gives 10,000 to a skill at 30", () => {
        expect(seen.oneSmallFavour).toMatchObject({ opened: 134, gained: 10000, closed: null, left: 0 });
    });

    it("A Tail of Two Cats' lamp refuses a skill below 30, then gives 2,500", () => {
        const used = seen.twoCats as { picks: { said: string[]; varp: number }[] };
        expect(used.picks[0].said).toContain('This lamp can only advance a skill of level 30 or higher.');
        expect(used.picks[0].varp).toBe(0);
        expect(used).toMatchObject({ opened: 134, gained: 2500, closed: null, left: 0 });
    });
});
