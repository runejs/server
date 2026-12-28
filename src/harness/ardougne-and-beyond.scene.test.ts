import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A crowd about the player, small enough for each to be in the mouse's reach. */
const crowd = (seed: number, spawns: Record<string, string>, at = { x: 3222, y: 3218 }) => {
    const TILES = [
        [-3, 2],
        [3, 2],
        [-3, -2],
        [3, -2],
        [-2, 4],
        [2, 4],
        [0, -4],
    ];
    const npcs: Record<string, Npc> = {};
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed });
        for (const [k, [name, key]] of Object.entries(spawns).entries()) {
            const [dx, dy] = TILES[k];
            npcs[name] = await scene.spawnNpc(key, { x: at.x + dx, y: at.y + dy }, 'SOUTH');
        }
        scene.placePlayer({ at, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const self = () => scene.world.findPlayer(scene.username)!;
    return {
        npcs,
        self,
        chat: async (): Promise<string[]> => (await player.look(1)).chat.map(({ text }) => text),
        screen: async (widget: number): Promise<string> => {
            for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== widget; tick++) {
                await time.advance(1);
            }
            return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
        },
        talkTo: async (npc: Npc, choices: string[] = [], ticks = 60): Promise<string> => {
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
            await clickInView(player, time, seen.ref, 'Talk-to');
            return talkThrough(player, time, choices, ticks);
        },
    };
};

/** Ardougne's mourners, those who live with them, and the parcel delivery team. */
describe('people of the Ardougnes', () => {
    const { npcs, chat, talkTo } = crowd(128, {
        mourner: 'rs:mourner:717',
        head: 'rs:head_mourner',
        byEdmonds: 'rs:mourner:718',
        quiet: 'rs:mourner:371',
        civilian: 'rs:civilian:787',
        clerk: 'rs:clerk',
        monk: 'rs:monk:281',
    });

    it('has a mourner outside the walls warn of the plague, and the head of them ask how one got in', async () => {
        const warned = await talkTo(npcs.mourner, ['What are the symptoms of the plague?']);
        expect(warned).toContain('This is no place for sight-seeing.');
        expect(warned).toContain('typical flu symptoms.');
        expect(await talkTo(npcs.head, ["So what's a mourner?"])).toContain("We're working for King Lathas of East Ardougne.");
        expect(await talkTo(npcs.byEdmonds)).toContain('Is it fancy dress?');
    });

    it("has Brother Omad's monk wish peace over his head", async () => {
        const wished = jest.spyOn(npcs.monk, 'say');
        await talkTo(npcs.monk, [], 10);
        expect(wished.mock.calls).toEqual([['Peace brother']]);
    });

    it('has a sick mourner say nothing', async () => {
        await talkTo(npcs.quiet, [], 10);
        expect(await chat()).toContain("The mourner doesn't feel like talking.");
    });

    it('has a civilian after mice, and the clerk guard a door', async () => {
        expect(await talkTo(npcs.civilian)).toContain("you don't see many around.");
        expect(await talkTo(npcs.clerk, ['Who is through that door?', "Ok, I'll leave him alone."])).toContain(
            'He has asked not to be disturbed.',
        );
    });
});

/** Their nurse and parcels, and those of Catherby, Seers' Village and Yanille. */
describe('a nurse, parcels, candles, seers and guards', () => {
    const SHOP = 300;
    const { npcs, talkTo, screen } = crowd(129, {
        nurse: 'rs:nurse_sarah',
        parcels: 'rs:rpdt_employee',
        candles: 'rs:candle_maker',
        seer: 'rs:seer',
        poison: 'rs:poison_salesman',
        guard: 'rs:tower_guard',
    });

    it('has each say their piece', async () => {
        expect(await talkTo(npcs.nurse)).toContain('how are you feeling?');
        expect(await talkTo(npcs.parcels)).toContain('Welcome to RPDT!');
        expect(await talkTo(npcs.seer, ['I seek knowledge and power!'])).toContain('power comes from battleaxes.');
        expect(await talkTo(npcs.poison)).toContain("I'm all sold out of poison at the moment.");
        expect(await talkTo(npcs.guard)).toContain('our business is our own!');
    });

    it('opens the candle shop', async () => {
        expect(await talkTo(npcs.candles, ['Yes Please.'])).toContain('Would you be interested in some of my fine candles?');
        expect(await screen(SHOP)).toMatch(/candle/i);
    });
});

/** The mourners' headquarters is no place for one not dressed for it. */
describe('a mourner in their headquarters', () => {
    const { npcs, self, talkTo } = crowd(130, { mourner: 'rs:mourner:369' });

    it("takes a doctor's gown for a doctor, and sets upon anyone else", async () => {
        const TORSO = 4;
        self().equipment.set(TORSO, { itemId: gameId('rs:doctors_gown'), amount: 1 });
        expect(await talkTo(npcs.mourner)).toContain('Hello Doc, I feel terrible.');
        expect(combatStateOf(npcs.mourner).target ?? null).toBeNull();
        self().equipment.set(TORSO, null);
        expect(await talkTo(npcs.mourner)).toContain('This is a restricted area!');
        expect(combatStateOf(npcs.mourner).target).toBe(self());
    });
});

/** Within the walls of West Ardougne, just inside its gate. */
describe('a mourner in West Ardougne', () => {
    const { npcs, talkTo } = crowd(131, { mourner: 'rs:mourner:717' }, { x: 2548, y: 3300 });

    it('wonders how the player got over', async () => {
        const said = await talkTo(npcs.mourner, ["I'm looking for a woman named Elena."]);
        expect(said).toContain('how did you get over here?');
        expect(said).toContain('She must be mad coming over here voluntarily.');
    });
});

/** The men and women who are townsfolk by name alone: West Ardougne's, shut in by the plague, and the werewolves of Canifis. */
describe('men and women with words of their own', () => {
    const { npcs, talkTo } = crowd(131, {
        outsider: 'rs:man:728',
        shutIn: 'rs:woman:354',
        kingTyras: 'rs:man:351',
        mourners: 'rs:woman:353',
        toughLife: 'rs:woman:360',
        werewolf: 'rs:woman:1027',
    });

    it('has West Ardougne ask to be let out, or to be let alone', async () => {
        expect(await talkTo(npcs.outsider)).toContain('An outsider! Can you get me out of this hell hole?');
        expect(await talkTo(npcs.shutIn)).toContain('People from the outside shut us in like animals.');
        expect(await talkTo(npcs.mourners, ['You should stand up to them more.'])).toContain(
            "They won't even let me send a letter out to my family.",
        );
    });

    it('has them answer what they are asked of the plague', async () => {
        const cursed = await talkTo(npcs.kingTyras, ['Why, what has he done?']);
        expect(cursed).toContain('Curse King Tyras.');
        expect(cursed).toContain('leaving us to clear up the pieces.');
        const tough = await talkTo(npcs.toughLife, ['Yes, living in a plague city must be hard.']);
        expect(tough).toContain('Life is tough.');
        expect(tough).toContain("I'm perfectly healthy, not gonna infect anyone.");
    });

    it('has a werewolf of Canifis snub whoever speaks to her, before a word is said', async () => {
        const snubs = [
            'If I were as ugly as you I would not dare to show my face in public!',
            'Out of my way, punk.',
            'Hmm... you smell strange...',
            'Leave me alone.',
            "Don't talk to me again if you value your life!",
            'Get lost!',
            "I don't have anything to give you so leave me alone, mendicant.",
            'Have you no manners?',
            "I don't have time for this right now.",
            'I have no interest in talking to a pathetic meat bag like yourself.',
        ];
        for (let time = 0; time < 3; time++) {
            const heard = await talkTo(npcs.werewolf);
            expect(snubs.filter(snub => heard.includes(snub))).toHaveLength(1);
            expect(heard).not.toContain("how's it going?");
        }
    });
});
