import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { ArenaStage, arenaStageOf } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import type { EntityView, Interfaces, PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Kolodion's duel, from 2004scape's scripts and a live OSRS recording: a player under 60 Magic is sent away; one
 * who agrees is sent into the arena, where Kolodion meets them as a man, refuses hand-to-hand combat, and on each
 * form beaten becomes the next (ogre, spider, ghost, demon) with its own line, until the demon falls and the player
 * is back in the cave, congratulated, the duel won and saved.
 */
const id = (key: string): number => findItem(key)!.gameId;
const SPELLBOOK = 192;
const FIRE_BLAST = 29;
const BESIDE_KOLODION = { x: 2539, y: 4714 };
const FORM_IDS: Record<string, number> = { human: 907, ogre: 908, spider: 909, ethereal: 910, demon: 911 };

const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
    [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].find(widget => widget.visible && widget.text === text);

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

/**
 * Plays a conversation through, clicking each continue line and the chosen options as the client draws them.
 */
const talkThrough = async (player: PlayerChannel, time: Lockstep, choices: string[], maxTicks = 60): Promise<string> => {
    const seen: string[] = [];
    let previous = '';
    for (let tick = 0; tick < maxTicks; tick++) {
        await time.advance(1);
        const interfaces = await player.interfaces();
        const lines = [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].filter(
            widget => widget.visible && widget.text,
        );
        const current = JSON.stringify(lines.map(line => line.text));
        seen.push(...lines.map(line => line.text!).filter(text => !seen.includes(text)));
        if (current !== previous) {
            previous = current;
            continue;
        }
        const choice = choices.map(text => dialogueLine(interfaces, text)).find(Boolean);
        const next = dialogueLine(interfaces, 'Click here to continue');
        if (choice) {
            await player.click(choice.ref);
            choices.splice(choices.indexOf(choice.text!), 1);
            previous = '';
        } else if (next) {
            await player.click(next.ref);
            previous = '';
        } else if (seen.length > 0 && interfaces.interfaces.dialogue === null && interfaces.interfaces.chatbox === null) {
            break;
        }
    }
    return seen.join(' ');
};

describe('Kolodion to a player under 60 Magic', () => {
    let scene: Scene;
    let said: string;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        scene.placePlayer({ at: BESIDE_KOLODION, skills: { magic: 59 } });
        const { player, time } = await scene.begin();
        const kolodion = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Kolodion')!;
        await player.click(kolodion.ref, 'Talk-to');
        said = await talkThrough(player, time, []);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns them away', () => {
        expect(said).toContain("Hah! A wizard of your level? Don't be absurd.");
        expect(arenaStageOf(scene.world.findPlayer(scene.username)!)).toBe(ArenaStage.NotStarted);
    });
});

describe("Kolodion's duel", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => scene.truth().player.position;
    const lines: string[] = [];
    const graphicsOnPlayer: number[] = [];
    /** What the client is told of him, by tick: the movements, and "says". */
    const told: { tick: number; what: number | 'says' }[] = [];
    let introduction = '';

    const kolodionSeen = async (): Promise<EntityView | undefined> =>
        (await player.look(10)).entities.find(
            entity => entity.type === 'npc' && entity.name === 'Kolodion' && Object.values(FORM_IDS).includes(entity.id!),
        );
    const kolodionServer = (): Npc | undefined =>
        scene.world.npcList.find(
            npc => npc && npc.name === 'Kolodion' && Object.values(FORM_IDS).includes(npc.id) && npc.instance === self().instance,
        );
    const overhead = (observations: Observation[]): string[] => {
        for (const { type, tick, animation } of observations) {
            if (type === 'npc.chat' || type === 'npc.animation') {
                told.push({ tick: Number(tick), what: type === 'npc.chat' ? 'says' : Number(animation) });
            }
        }
        return observations
            .filter(observation => observation.type === 'npc.chat')
            .map(observation => String(observation.message ?? observation.text));
    };

    /** Casts Fire Blast at Kolodion until his form is not `form` any more, or the casts run out. */
    const castUntilChanged = async (form: string, maxCasts = 40): Promise<void> => {
        for (let cast = 0; cast < maxCasts; cast++) {
            const seen = await kolodionSeen();
            if (!seen || seen.id !== FORM_IDS[form]) {
                return;
            }
            await player.openTab(6);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | FIRE_BLAST}`);
            await player.click(seen.ref, 'Cast');
            const observations = (await time.advance(5)).observations;
            lines.push(...overhead(observations), ...messages(observations));
            graphicsOnPlayer.push(...observations.filter(o => o.type === 'self.graphic').map(o => Number(o.id)));
        }
    };

    /** Waits until Kolodion shows as `form`. */
    const untilForm = async (form: string, maxTicks = 12): Promise<void> => {
        for (let tick = 0; tick < maxTicks && (await kolodionSeen())?.id !== FORM_IDS[form]; tick++) {
            lines.push(...overhead((await time.advance(1)).observations));
        }
        // His line comes as he starts to fight, a tick or two after he appears
        lines.push(...overhead((await time.advance(3)).observations));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        scene.placePlayer({
            at: BESIDE_KOLODION,
            skills: { magic: 99, hitpoints: 99, defence: 99, prayer: 99 },
            inventory: [
                { itemId: id('rs:fire_rune'), amount: 5000 },
                { itemId: id('rs:air_rune'), amount: 5000 },
                { itemId: id('rs:death_rune'), amount: 5000 },
            ],
        });
        ({ player, time } = await scene.begin());
        const kolodion = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Kolodion')!;
        await player.click(kolodion.ref, 'Talk-to');
        introduction = await talkThrough(player, time, ['Can I fight here?', 'Yes indeedy.', "Ok, let's fight."]);
        await untilForm('human', 20);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('agrees to the duel in his own words, and sends the player into the arena', () => {
        expect(introduction).toContain('I am the great Kolodion, master of battle magic');
        expect(introduction).toContain('Before I can accept you in, we must duel.');
        expect(at()).toEqual({ x: 3105, y: 3934, level: 0 });
    });

    it('meets them there as a man, who says they must prove themselves', async () => {
        expect((await kolodionSeen())?.id).toBe(FORM_IDS.human);
        expect(lines).toContain('You must prove yourself... now!');
        expect(arenaStageOf(self())).toBe(ArenaStage.Started);
    });

    it('allows only magic in the arena', async () => {
        const seen = (await kolodionSeen())!;
        await player.click(seen.ref, 'Attack');
        expect(messages((await time.advance(2)).observations)).toContain('Kolodion allows only magical combat within the arena.');
    });

    it('becomes an ogre when the man is beaten', async () => {
        await castUntilChanged('human');
        await untilForm('ogre');
        expect((await kolodionSeen())?.id).toBe(FORM_IDS.ogre);
        expect(lines).toContain("This is only the beginning; you can't beat me!");
        expect(arenaStageOf(self())).toBe(ArenaStage.Ogre);
    });

    it("casts the gods' spells back: their strike, claws or flames, or the splash", () => {
        expect(graphicsOnPlayer.some(graphic => [76, 77, 78, 85].includes(graphic))).toBe(true);
    });

    it('then a spider, a ghost and a demon, each with its line', async () => {
        for (const [form, next, line] of [
            ['ogre', 'spider', 'Foolish mortal; I am unstoppable.'],
            ['spider', 'ethereal', 'Now you feel it... The dark energy.'],
            ['ethereal', 'demon', 'Aaaaaaaarrgghhhh! The power!'],
        ]) {
            // Brought to its last hitpoint so the scene does not take the whole fight's minutes
            setHitpoints(kolodionServer()!, 1);
            await castUntilChanged(form);
            await untilForm(next);
            expect([form, (await kolodionSeen())?.id]).toEqual([form, FORM_IDS[next]]);
            expect(lines).toContain(line);
        }
        expect(arenaStageOf(self())).toBe(ArenaStage.Demon);
    });

    it.each([
        ['ogre', 134],
        ['spider', 149],
        ['ghost', 715],
        ['demon', 4681],
    ])('as the %s has done appearing two ticks on, and speaks and strikes from the third (OSRS 3344)', (_, appears) => {
        const from = told.findIndex(({ what }) => what === appears);
        const { tick } = told[from];
        const after = told.slice(from + 1).filter(each => each.tick <= tick + 3);
        expect(after[0]).toEqual({ tick: tick + 2, what: -1 });
        // Nothing of his before it that the client would not draw
        expect(after.slice(1).every(each => each.tick === tick + 3)).toBe(true);
        expect(after).toContainEqual({ tick: tick + 3, what: 'says' });
    });

    it('sends the player back to the cave when the demon falls, a worthy battle mage', async () => {
        setHitpoints(kolodionServer()!, 1);
        await castUntilChanged('demon');
        const said = await talkThrough(player, time, [], 30);
        expect(at()).toEqual({ x: 2540, y: 4716, level: 0 });
        expect(said).toContain('Well done, young adventurer; you truly are a worthy battle mage.');
        expect(arenaStageOf(self())).toBe(ArenaStage.Complete);
        expect(kolodionServer()).toBeUndefined();
    });
});

describe('coming back to the duel', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const formInWorld = () =>
        scene.world.npcList.find(
            npc => npc && npc.name === 'Kolodion' && Object.values(FORM_IDS).includes(npc.id) && npc.instance === self().instance,
        );
    let said = '';
    const chat: string[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        scene.placePlayer({ at: BESIDE_KOLODION, skills: { magic: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        // A player who beat the man and left
        self().savedMetadata.mageArena = { stage: ArenaStage.Ogre, casts: {} };
        const kolodion = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Kolodion')!;
        await player.click(kolodion.ref, 'Talk-to');
        said = await talkThrough(player, time, []);
        for (let tick = 0; tick < 14; tick++) {
            chat.push(
                ...(await time.advance(1)).observations
                    .filter(observation => observation.type === 'npc.chat')
                    .map(observation => String(observation.text)),
            );
        }
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('meets the form the player had reached', () => {
        expect(said).toContain('You return, young conjurer.');
        expect(formInWorld()?.id).toBe(FORM_IDS.ogre);
        expect(chat).toContain('Let us continue with our battle');
    });

    it('lets that Kolodion go when the player leaves the arena', async () => {
        // To the wall's lever, inside the arena
        self().teleport(new Position(3105, 3951, 0));
        await time.advance(3);
        const near = (await player.look(5)).entities.find(
            entity => entity.type === 'object' && entity.name === 'Lever' && entity.at.x === 3105 && entity.at.y === 3952,
        )!;
        await player.click(near.ref, 'Pull');
        await time.advance(10);
        expect(scene.truth().player.position).toEqual({ x: 3105, y: 3956, level: 0 });
        expect(formInWorld()).toBeUndefined();
        expect(self().savedMetadata.mageArena.stage).toBe(ArenaStage.Ogre);
    });
});
