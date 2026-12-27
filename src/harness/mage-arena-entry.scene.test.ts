import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { teleblock } from '@plugins/combat/core/teleblock';
import type { Observation } from './clock';
import type { Interfaces, PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Getting to the Mage Arena as the 435 map has it (the later entrance OSRS kept, research/MAGE-ARENA.md): the webs
 * of the house north-west of the arena are slashed, its lever sends the player down to the cave and the cave's
 * lever back up, the levers on the arena's wall cross it both ways, and a Tele Block holds the player at a lever.
 * In the cave Gundai banks and Lundail sells runes. The Ardougne lever warns, then sends the player to the Deserted
 * Keep, and the keep's lever back.
 */
const id = (key: string): number => findItem(key)!.gameId;
const BANK_SCREEN = 12;
const SHOP_SCREEN = 300;

const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
    Object.values(interfaces.widgets)
        .flat()
        .find(widget => widget !== undefined && widget.visible && widget.text === text);

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));
const animations = (observations: Observation[]): number[] =>
    observations.filter(observation => observation.type === 'self.animation').map(observation => Number(observation.id));
const sounds = (observations: Observation[]): number[] =>
    observations.filter(observation => observation.type === 'message.PlaySound').map(observation => Number(observation.soundId));

describe('getting to the Mage Arena', () => {
    // Inside the ruined house, its lever on the west wall beside, a web in its east doorway
    const IN_THE_HOUSE = { x: 3091, y: 3957 };
    const HOUSE_WEB = { x: 3092, y: 3957 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => scene.truth().player.position;

    /**
     * Plays a conversation through, clicking each continue line and the chosen options as the client draws them.
     */
    const talkThrough = async (choices: string[], maxTicks = 30): Promise<string[]> => {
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
            const choice = choices.map(text => dialogueLine(interfaces, text)).find(Boolean);
            const next = dialogueLine(interfaces, 'Click here to continue');
            if (current !== previous) {
                previous = current;
                continue;
            }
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
        return seen;
    };

    /** Walks beside a cave NPC wherever its wandering has taken it, so the client has it on screen. */
    const walkUpTo = async (name: string): Promise<void> => {
        const npc = scene.world.npcList.find(
            candidate => candidate?.name === name && candidate.position.distanceBetween(self().position) < 16,
        )!;
        await player.walkTo(npc.position.x, npc.position.y - 1);
        await time.advance(8);
    };

    const pull = async (x: number, y: number, ticks: number): Promise<Observation[]> => {
        const lever = (await player.look(10)).entities.find(
            entity => entity.type === 'object' && entity.name === 'Lever' && entity.at.x === x && entity.at.y === y,
        )!;
        await player.click(lever.ref, 'Pull');
        return (await time.advance(ticks)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({
            at: IN_THE_HOUSE,
            skills: { magic: 60, hitpoints: 99 },
            equipment: { main_hand: id('rs:iron_scimitar') },
            inventory: [{ itemId: id('rs:coins'), amount: 10_000 }],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('slashes the web with a wielded scimitar, one try in five, and the web stays cut', async () => {
        const said: string[] = [];
        for (let tries = 0; tries < 30 && !said.includes('You slash the web apart.'); tries++) {
            const web = (await player.look(3)).entities.find(
                entity => entity.type === 'object' && entity.name === 'Web' && entity.at.x === HOUSE_WEB.x && entity.at.y === HOUSE_WEB.y,
            )!;
            await player.click(web.ref, 'Slash');
            said.push(...messages((await time.advance(3)).observations));
        }
        expect(said).toContain('You slash the web apart.');
        const stillThere = (await player.look(3)).entities.some(
            entity => entity.type === 'object' && entity.name === 'Web' && entity.at.x === HOUSE_WEB.x && entity.at.y === HOUSE_WEB.y,
        );
        expect(stillThere).toBe(false);
    });

    it('is held at the lever by a Tele Block', async () => {
        teleblock(self(), self());
        const seen = await pull(3090, 3956, 8);
        expect(messages(seen)).toContain('A teleport block has been cast on you.');
        expect(messages(seen)).not.toContain('You pull the lever...');
        expect(at()).toEqual({ x: 3090, y: 3956, level: 0 });
        delete self().savedMetadata.teleblock;
    });

    it("sends the player down to the cave from the house's lever, as live OSRS does", async () => {
        const seen = await pull(3090, 3956, 12);
        expect(at()).toEqual({ x: 2539, y: 4712, level: 0 });
        expect(messages(seen)).toEqual(expect.arrayContaining(['You pull the lever...', "... and teleport into the mage's cave."]));
        expect(animations(seen)).toEqual(expect.arrayContaining([2140, 714]));
        expect(sounds(seen)).toEqual(expect.arrayContaining([2400, 200]));
    });

    it('opens the bank from Gundai', async () => {
        await walkUpTo('Gundai');
        const gundai = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'Gundai')!;
        await player.click(gundai.ref, 'Talk-to');
        const said = await talkThrough(["Cool, I'd like to access my bank account please."]);
        expect(said.join(' ')).toContain("I'm a banker, the only one around these dangerous parts.");
        expect((await player.interfaces()).interfaces.screen).toBe(BANK_SCREEN);
    });

    it("trades runes from Lundail's shop", async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await walkUpTo('Lundail');
        const lundail = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.name === 'Lundail')!;
        await player.click(lundail.ref, 'Trade');
        // Traded with from beside him, square on: a barrel stands south of his spawn, so that may be round him
        for (let tick = 0; tick < 12 && self().metadata.lastOpenedShopKey === undefined; tick++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect(self().metadata.lastOpenedShopKey).toBe('rs:lundails_arena_side_rune_shop');
        expect((await player.interfaces()).interfaces.screen).toBe(SHOP_SCREEN);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it("sends the player back up from the cave's lever", async () => {
        await player.walkTo(2538, 4713);
        await time.advance(12);
        const seen = await pull(2539, 4712, 12);
        expect(at()).toEqual({ x: 3090, y: 3956, level: 0 });
        expect(messages(seen)).toContain("... and teleport out of the mage's cave.");
    });

    it("crosses the arena's wall both ways by its levers", async () => {
        self().teleport(new Position(3104, 3957, 0));
        await time.advance(2);
        const inward = await pull(3104, 3956, 10);
        expect(at()).toEqual({ x: 3105, y: 3951, level: 0 });
        expect(messages(inward)).toContain('... and get teleported into the arena!');
        expect(animations(inward)).toEqual(expect.arrayContaining([2710, 714]));

        const outward = await pull(3105, 3952, 10);
        expect(at()).toEqual({ x: 3105, y: 3956, level: 0 });
        expect(messages(outward)).toContain('... and get teleported out of the arena!');
    });

    it('warns at the Ardougne lever, then sends the player to the Deserted Keep, and its lever back', async () => {
        self().teleport(new Position(2562, 3311, 0));
        await time.advance(3);
        const lever = (await player.look(5)).entities.find(entity => entity.type === 'object' && entity.name === 'Lever')!;
        await player.click(lever.ref, 'Pull');
        const said = await talkThrough(["Yes I'm brave."], 20);
        expect(said.join(' ')).toContain('Warning! Pulling the lever will teleport you deep into the wilderness.');
        expect(said.join(' ')).toContain('Are you sure you wish to pull it?');
        await time.advance(8);
        expect(at()).toEqual({ x: 3154, y: 3924, level: 0 });

        // The keep's region is drawn a few ticks after the arrival; its lever's handle is high on the wall
        await time.advance(4);
        const keepLever = (await player.look(5)).entities.find(
            entity => entity.type === 'object' && entity.name === 'Lever' && entity.at.x === 3153 && entity.at.y === 3923,
        )!;
        await player.click(keepLever.ref, 'Pull');
        const back = (await time.advance(14)).observations;
        expect(messages(back)).toContain('...And teleport out of the wilderness.');
        expect(at()).toEqual({ x: 2562, y: 3311, level: 0 });
    });
});
