import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hitpointsOf, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { PLAYER_RESPAWN } from '@plugins/combat/core/death';
import { dealDamage } from '@plugins/combat/core/hits';
import { incantationOf, playArisVision, startDelrithEncounter } from '@plugins/quests/demon-slayer/set-pieces/api';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Conversation } from './util/conversation';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Demon Slayer's set pieces through the client: Gypsy Aris's vision of Wally, with the player's own incantation in
 * his mouth; and the stone circle, where the wizards summon Delrith, Denath flees, and the fight ends in Weakened
 * Delrith and the incantation: a wrong one raises him at full hitpoints, the right one banishes him.
 *
 * The quest that calls these is rune-js-quests'; the scene calls them as its stage handlers will. Delrith is brought
 * to nothing by the scene (combat is tested on its own), and the three wizards who stay to fight are sent away first:
 * a hit closes the chatbox the incantation is said in, which is the game's way but not what is tested here.
 */
const SILVERLIGHT = 2402;
const RUNE_SCIMITAR = 1333;
const MITHRIL_PLATEBODY = 1121;
const IRON_PLATEBODY = 1115;
const LOBSTER = 379;
const BRONZE_DAGGER = 1205;
const BONES = 526;
const SONG_WALLY = 196;
const SONG_DELRITH_SUMMONING = 195;
const VORTEX = 'The vortex collapses. That was the wrong incantation.';

/**
 * Clicks through whatever the chatbox shows until `done` holds, noting every line read on the way; gives up after
 * `maxTicks`. A chatbox that has just changed is clicked only once the client has drawn it again (`Conversation`).
 */
const readThrough = async (chat: Conversation, time: Lockstep, done: () => boolean, read: string[], maxTicks = 80): Promise<void> => {
    let previous = '';
    for (let tick = 0; tick < maxTicks && !done(); tick++) {
        const shown = await chat.text();
        read.push(...shown.filter(text => !read.includes(text)));
        const current = JSON.stringify(shown);
        if (current === previous && shown.includes('Click here to continue')) {
            await chat.click('Click here to continue');
            previous = '';
            continue;
        }
        previous = current;
        await time.advance(1);
    }
};

/** Whether the lines read include this text, whole or wrapped over several chatbox lines. */
const readIn = (read: string[], text: string): boolean => read.includes(text) || read.join(' ').includes(text);

/**
 * Answers the incantation's five menus with these words, reading through the player's lines between them. Like
 * `readThrough`, it clicks only what the chatbox has shown for a whole tick.
 */
const sayWords = async (chat: Conversation, time: Lockstep, words: string[], read: string[]): Promise<void> => {
    for (const word of words) {
        let previous = '';
        let said = false;
        for (let tick = 0; tick < 20 && !said; tick++) {
            const shown = await chat.text();
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            const settled = current === previous;
            previous = current;
            if (settled && shown.includes('Select an Option') && shown.includes(word)) {
                await chat.click(word);
                said = true;
            } else if (settled && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
            } else {
                await time.advance(1);
            }
        }
        if (!said) {
            throw new Error(`the incantation never offered "${word}"; the chatbox shows ${JSON.stringify(await chat.text())}`);
        }
    }
};

describe("Gypsy Aris's vision", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const songs: number[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({ at: { x: 3203, y: 3424 } });
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;
        const playSong = owner.outgoingPackets.playSong.bind(owner.outgoingPackets);
        owner.outgoingPackets.playSong = (id: number) => {
            songs.push(id);
            playSong(id);
        };
        const start = { x: owner.position.x, y: owner.position.y };
        let outcome: string | null = null;
        void playArisVision(owner).then(result => (outcome = result));
        const read: string[] = [];
        let sawWally = false;
        const chat = new Conversation(player, time);
        let previous = '';
        for (let tick = 0; tick < 80 && outcome === null; tick++) {
            sawWally ||= (await player.look(10)).entities.some(entity => entity.name === 'Wally');
            const shown = await chat.text();
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            if (current === previous && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
                continue;
            }
            previous = current;
            await time.advance(1);
        }
        seen.vision = {
            outcome,
            sawWally,
            incantation: read.some(text => text.includes(`${incantationOf(owner).join('... ')}!`)),
            narrated: read.some(text => text.startsWith('Wally managed to arrive at the stone circle')),
            boast: read.includes('I am the greatest demon slayer EVER!'),
            song: songs.includes(SONG_WALLY),
            back: { x: owner.position.x, y: owner.position.y } as object,
            start,
        };
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("shows Wally saying the player's own incantation, Aris narrating, to his song, and brings the player back", () => {
        const vision = seen.vision as Record<string, unknown>;
        expect(vision).toMatchObject({ outcome: 'finished', sawWally: true, incantation: true, narrated: true, boast: true, song: true });
        expect(vision.back).toEqual(vision.start);
    });
});

describe('Delrith at the stone circle', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const songs: number[] = [];
    const owner = (): Player => scene.world.findPlayer(scene.username)!;
    const inFight = (key: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.key === key && npc.instanceId === owner().instance.instanceId) ?? undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 102 });
        scene.placePlayer({
            at: { x: 3229, y: 3378 },
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 90 },
            equipment: { main_hand: SILVERLIGHT },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        const playSong = owner().outgoingPackets.playSong.bind(owner().outgoingPackets);
        owner().outgoingPackets.playSong = (id: number) => {
            songs.push(id);
            playSong(id);
        };
        const start = { x: owner().position.x, y: owner().position.y };
        let outcome: string | null = null;
        void startDelrithEncounter(owner()).then(
            result => (outcome = result),
            error => (seen.failed = String(error)),
        );
        const chat = new Conversation(player, time);

        // The summoning, read through to the fight
        const read: string[] = [];
        await readThrough(chat, time, () => inFight('rs:delrith') !== undefined, read, 120);
        const entities = (await player.look(10)).entities;
        seen.summoned = {
            denath: readIn(read, 'Arise, O mighty Delrith! Bring destruction to this soft, weak city!'),
            spell: read.includes('The wizards cast an evil spell...'),
            fled: read.includes("I've got to get out of here..."),
            song: songs.includes(SONG_DELRITH_SUMMONING),
            delrith: entities.some(entity => entity.name === 'Delrith'),
            wizards: entities.filter(entity => entity.name === 'Dark wizard').length,
            denathGone: !entities.some(entity => entity.name === 'Denath'),
        };

        // The wizards are sent away (see above), and Delrith brought to nothing
        for (const npc of scene.world.npcList) {
            if (npc && npc.key === 'rs:dark_wizard:4658' && npc.instanceId === owner().instance.instanceId) {
                npc.despawn();
            }
        }
        const words = incantationOf(owner());
        dealDamage(inFight('rs:delrith')!, { damage: 50, source: owner() });
        await time.advance(3);
        const weakened = inFight('rs:weakened_delrith');
        seen.weakened = {
            weakened: Boolean(weakened),
            asked: (await chat.text()).includes('Now what was that incantation again?'),
        };

        // A wrong incantation: he rises again at full hitpoints
        const asked: string[] = [];
        const wrongOrder = [...words].reverse();
        await sayWords(chat, time, wrongOrder, asked);
        await readThrough(chat, time, () => readIn(asked, VORTEX), asked, 15);
        const risen = inFight('rs:delrith');
        seen.wrong = {
            said: asked.includes(`${wrongOrder[0]}...`),
            collapsed: readIn(asked, VORTEX),
            risen: Boolean(risen),
            full: risen ? hitpointsOf(risen) === maxHitpointsOf(risen) : false,
        };
        // The box read away
        await readThrough(chat, time, () => false, asked, 3);

        // The right one: banished, the fight won, the player back in the shared world
        dealDamage(inFight('rs:delrith')!, { damage: 50, source: owner() });
        await time.advance(3);
        const said: string[] = [];
        await sayWords(chat, time, words, said);
        await readThrough(chat, time, () => outcome !== null, said, 60);
        // The message after the fight reaches the client a tick later
        await time.advance(2);
        seen.right = {
            outcome,
            sucked: readIn(said, 'Delrith is sucked into the vortex...'),
            dimension: readIn(said, '...back into the dark dimension from which he came.'),
            scurry: (await player.look(1)).chat.some(
                line => line.text === 'You scurry away from the enraged dark wizards having defeated the demon.',
            ),
            shared: owner().instance.instanceId === scene.world.globalInstance.instanceId,
            back: { x: owner().position.x, y: owner().position.y } as object,
            start,
        };
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('summons Delrith: Denath and the wizards chant, the spell is cast, Denath flees, three wizards stay to fight', () => {
        expect(seen.failed).toBeUndefined();
        expect(seen.summoned).toEqual({ denath: true, spell: true, fled: true, song: true, delrith: true, wizards: 3, denathGone: true });
    });

    it('weakens Delrith brought to nothing, and asks for the incantation', () => {
        expect(seen.weakened).toEqual({ weakened: true, asked: true });
    });

    it('raises him at full hitpoints on a wrong incantation', () => {
        expect(seen.wrong).toEqual({ said: true, collapsed: true, risen: true, full: true });
    });

    it('banishes him on the right one: the fight is won and the player is back in the shared world', () => {
        const right = seen.right as Record<string, unknown>;
        expect(right).toMatchObject({ outcome: 'won', sucked: true, dimension: true, scurry: true, shared: true });
        expect(right.back).toEqual(right.start);
    });
});

describe('the stone circle cut short', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = (): Player => scene.world.findPlayer(scene.username)!;
    const delriths = (): number =>
        scene.world.npcList.filter(npc => npc?.key === 'rs:delrith' || npc?.key === 'rs:weakened_delrith').length;
    const delrithInFight = (): boolean =>
        scene.world.npcList.some(npc => npc?.key === 'rs:delrith' && npc.instanceId === owner().instance.instanceId);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103 });
        scene.placePlayer({
            at: { x: 3229, y: 3378 },
            skills: { hitpoints: 10 },
            equipment: { main_hand: SILVERLIGHT },
            inventory: [RUNE_SCIMITAR, MITHRIL_PLATEBODY, IRON_PLATEBODY, LOBSTER, BRONZE_DAGGER],
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        // The world's own Delrith (main's spawns) is not the fight's
        const before = delriths();

        // A logout in the middle of the summoning: the fight is over before it began
        let first: string | null = null;
        void startDelrithEncounter(owner()).then(result => (first = result));
        await time.advance(8);
        await scene.relog(time);
        await time.advance(4);
        seen.loggedOut = { outcome: first, delriths: delriths() - before };

        // Summoned again, read through to the fight, and dead in it
        let second: string | null = null;
        void startDelrithEncounter(owner()).then(result => (second = result));
        await readThrough(new Conversation(player, time), time, delrithInFight, [], 120);
        const { x, y, level } = owner().position;
        dealDamage(owner(), { damage: 50 });
        for (let tick = 0; tick < 30 && second === null; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        const onTheTile = scene.world.globalInstance
            .getTileModifications(new Position(x, y, level))
            .mods.worldItems.map(item => item.itemId);
        seen.died = {
            outcome: second,
            delriths: delriths() - before,
            respawned: { x: owner().position.x, y: owner().position.y },
            kept: owner()
                .inventory.items.filter(item => item !== null)
                .map(item => item!.itemId)
                .sort(),
            dropped: onTheTile.sort(),
            shared: owner().instance.instanceId === scene.world.globalInstance.instanceId,
        };
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('settles as left when the player logs out during the summoning, leaving no Delrith behind', () => {
        expect(seen.loggedOut).toEqual({ outcome: 'left', delriths: 0 });
    });

    it('is an ordinary death: Lumbridge, three items kept, the rest on the tile of the death in the shared world', () => {
        expect(seen.died).toEqual({
            outcome: 'died',
            delriths: 0,
            respawned: { x: PLAYER_RESPAWN.x, y: PLAYER_RESPAWN.y },
            kept: [RUNE_SCIMITAR, MITHRIL_PLATEBODY, IRON_PLATEBODY].sort(),
            // Silverlight cannot be traded, so it is gone rather than dropped, as 2004scape's inv_dropall deletes it
            dropped: [LOBSTER, BRONZE_DAGGER, BONES].sort(),
            shared: true,
        });
    });
});
