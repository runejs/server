import { ByteBuffer } from '@runejs/common';
import { NpcConfig } from '@runejs/filestore';

/*
 * The 435 NPC definition codec (config group 9), mirroring the client's ActorDefinitionLoader opcode for opcode.
 */

/**
 * What the client knows of one NPC. A field is set only when the NPC's file carries the opcode for it; the client's
 * defaults apply otherwise (name "null", size 1, scale 128, combat level -1, no head icon, turning 32, drawn on the
 * minimap, clickable). `encodeNpcFile` writes only the fields that are set, so a file decodes, encodes and decodes
 * to the same definition.
 */
export class NpcDefinition {
    gameId: number;
    /** Body models (opcode 1). */
    models?: number[];
    name?: string;
    /** Tiles across (opcode 12). */
    size?: number;
    standAnimation?: number;
    walkAnimation?: number;
    turnLeftAnimation?: number;
    turnRightAnimation?: number;
    /** Walking backwards and sideways: written with the walk animation as opcode 17, when set. */
    turnAroundAnimation?: number;
    turnRightQuarterAnimation?: number;
    turnLeftQuarterAnimation?: number;
    /** The five right-click options, as written: a "Hidden" slot stays "Hidden" here (the client reads it as none). */
    options?: (string | null)[];
    /** Recolours, [from, to] (opcode 40: the file writes the colour the model has, then the one drawn). */
    colours?: [number, number][];
    /** Chathead models (opcode 60). */
    headModels?: number[];
    /** Opcode 93: not drawn on the minimap. */
    hiddenOnMinimap?: boolean;
    combatLevel?: number;
    scaleX?: number;
    scaleY?: number;
    /** Opcode 99: drawn over what shares its tile. */
    renderPriority?: boolean;
    /** Signed bytes, as stored (the client multiplies contrast by 5). */
    ambient?: number;
    contrast?: number;
    headIcon?: number;
    turnSpeed?: number;
    /**
     * What it turns into for a player (opcode 106): by a varbit, or a varp, -1 for none; `children[value]` is the NPC
     * shown, -1 for nothing.
     */
    transforms?: { varbit: number; varp: number; children: number[] };
    /** Opcode 107: cannot be clicked. */
    unclickable?: boolean;
}

/** Signed byte, as the client reads opcodes 100 and 101. */
const signedByte = (value: number): number => (value > 127 ? value - 256 : value);

export const encodeNpcFile = (npc: NpcDefinition): Buffer => {
    const buffer = new ByteBuffer(5000);
    const byte = (value: number) => buffer.put(value & 0xff, 'BYTE');
    const short = (value: number) => buffer.put(value & 0xffff, 'SHORT');
    const shorts = (opcode: number, values: number[] | undefined) => {
        if (values) {
            byte(opcode);
            byte(values.length);
            values.forEach(short);
        }
    };
    const shortField = (opcode: number, value: number | undefined) => {
        if (value !== undefined) {
            byte(opcode);
            short(value);
        }
    };

    shorts(1, npc.models);
    if (npc.name !== undefined) {
        byte(2);
        buffer.putString(npc.name);
    }
    if (npc.size !== undefined) {
        byte(12);
        byte(npc.size);
    }
    shortField(13, npc.standAnimation);
    const turnsAround =
        npc.turnAroundAnimation !== undefined || npc.turnRightQuarterAnimation !== undefined || npc.turnLeftQuarterAnimation !== undefined;
    if (!turnsAround) {
        shortField(14, npc.walkAnimation);
    }
    shortField(15, npc.turnLeftAnimation);
    shortField(16, npc.turnRightAnimation);
    if (turnsAround) {
        byte(17);
        for (const value of [npc.walkAnimation, npc.turnAroundAnimation, npc.turnRightQuarterAnimation, npc.turnLeftQuarterAnimation]) {
            short(value ?? 0xffff);
        }
    }
    npc.options?.forEach((option, slot) => {
        if (option !== null && option !== undefined) {
            byte(30 + slot);
            buffer.putString(option);
        }
    });
    if (npc.colours) {
        byte(40);
        byte(npc.colours.length);
        for (const [from, to] of npc.colours) {
            short(from);
            short(to);
        }
    }
    shorts(60, npc.headModels);
    if (npc.hiddenOnMinimap) {
        byte(93);
    }
    shortField(95, npc.combatLevel);
    shortField(97, npc.scaleX);
    shortField(98, npc.scaleY);
    if (npc.renderPriority) {
        byte(99);
    }
    if (npc.ambient !== undefined) {
        byte(100);
        byte(npc.ambient);
    }
    if (npc.contrast !== undefined) {
        byte(101);
        byte(npc.contrast);
    }
    shortField(102, npc.headIcon);
    shortField(103, npc.turnSpeed);
    if (npc.transforms) {
        byte(106);
        short(npc.transforms.varbit);
        short(npc.transforms.varp);
        byte(npc.transforms.children.length - 1);
        npc.transforms.children.forEach(short);
    }
    if (npc.unclickable) {
        byte(107);
    }
    byte(0);
    return Buffer.from(buffer.flipWriter());
};

export const decodeNpcFile = (gameId: number, file: Buffer): NpcDefinition => {
    const npc = new NpcDefinition();
    npc.gameId = gameId;
    const buffer = ByteBuffer.fromNodeBuffer(Buffer.from(file));
    const byte = () => buffer.get('BYTE', 'UNSIGNED');
    const short = () => buffer.get('SHORT', 'UNSIGNED');
    const id = () => {
        const value = short();
        return value === 0xffff ? -1 : value;
    };
    while (buffer.readable > 0) {
        const opcode = byte();
        if (opcode === 0) {
            break;
        }
        if (opcode === 1) {
            npc.models = Array.from({ length: byte() }, short);
        } else if (opcode === 2) {
            npc.name = buffer.getString();
        } else if (opcode === 12) {
            npc.size = byte();
        } else if (opcode === 13) {
            npc.standAnimation = short();
        } else if (opcode === 14) {
            npc.walkAnimation = short();
        } else if (opcode === 15) {
            npc.turnLeftAnimation = short();
        } else if (opcode === 16) {
            npc.turnRightAnimation = short();
        } else if (opcode === 17) {
            npc.walkAnimation = short();
            npc.turnAroundAnimation = short();
            npc.turnRightQuarterAnimation = short();
            npc.turnLeftQuarterAnimation = short();
        } else if (opcode >= 30 && opcode < 35) {
            npc.options ??= [null, null, null, null, null];
            npc.options[opcode - 30] = buffer.getString();
        } else if (opcode === 40) {
            npc.colours = Array.from({ length: byte() }, () => [short(), short()] as [number, number]);
        } else if (opcode === 60) {
            npc.headModels = Array.from({ length: byte() }, short);
        } else if (opcode === 93) {
            npc.hiddenOnMinimap = true;
        } else if (opcode === 95) {
            npc.combatLevel = short();
        } else if (opcode === 97) {
            npc.scaleX = short();
        } else if (opcode === 98) {
            npc.scaleY = short();
        } else if (opcode === 99) {
            npc.renderPriority = true;
        } else if (opcode === 100) {
            npc.ambient = signedByte(byte());
        } else if (opcode === 101) {
            npc.contrast = signedByte(byte());
        } else if (opcode === 102) {
            npc.headIcon = short();
        } else if (opcode === 103) {
            npc.turnSpeed = short();
        } else if (opcode === 106) {
            const varbit = id();
            const varp = id();
            const children = Array.from({ length: byte() + 1 }, id);
            npc.transforms = { varbit, varp, children };
        } else if (opcode === 107) {
            npc.unclickable = true;
        } else {
            throw new Error(`NPC ${gameId} has opcode ${opcode}, which the 435 client does not read.`);
        }
    }
    return npc;
};

/**
 * What the server has always read of an NPC (@runejs/filestore's NpcConfig), from a definition: the same fields, with
 * the same names and the same quirks, so nothing that reads an NPC changes when its definition comes from config
 * instead of the cache. Opcode 17's turns are `turnAround`, `turnRight` and `turnLeft` there; opcodes 15 and 16,
 * colours, ambient and contrast are not kept; a "Hidden" option is none.
 */
export const npcConfigFromDefinition = (npc: NpcDefinition): NpcConfig => {
    const config = new NpcConfig();
    config.gameId = npc.gameId;
    if (npc.models) {
        config.model.models = [...npc.models];
    }
    if (npc.headModels) {
        config.model.headModels = [...npc.headModels];
    }
    if (npc.name !== undefined) {
        config.name = npc.name;
    }
    if (npc.size !== undefined) {
        config.rendering.boundary = npc.size;
    }
    if (npc.standAnimation !== undefined) {
        config.animations.stand = npc.standAnimation;
    }
    if (npc.walkAnimation !== undefined) {
        config.animations.walk = npc.walkAnimation;
    }
    if (npc.turnAroundAnimation !== undefined) {
        config.animations.turnAround = npc.turnAroundAnimation;
    }
    if (npc.turnRightQuarterAnimation !== undefined) {
        config.animations.turnRight = npc.turnRightQuarterAnimation;
    }
    if (npc.turnLeftQuarterAnimation !== undefined) {
        config.animations.turnLeft = npc.turnLeftQuarterAnimation;
    }
    if (npc.options) {
        // NpcConfig types its options as strings, but has always held null for a slot with none
        config.options = npc.options.map(option => (option === null || option.toLowerCase() === 'hidden' ? null : option)) as string[];
    }
    if (npc.hiddenOnMinimap) {
        config.minimapVisible = false;
    }
    if (npc.combatLevel !== undefined) {
        config.combatLevel = npc.combatLevel;
    }
    if (npc.scaleX !== undefined) {
        config.rendering.sizeX = npc.scaleX;
    }
    if (npc.scaleY !== undefined) {
        config.rendering.sizeY = npc.scaleY;
    }
    if (npc.renderPriority) {
        config.rendering.renderPriority = true;
    }
    if (npc.headIcon !== undefined) {
        config.headIcon = npc.headIcon;
    }
    if (npc.turnSpeed !== undefined) {
        config.turnDegrees = npc.turnSpeed;
    }
    if (npc.transforms) {
        config.varbitId = npc.transforms.varbit;
        config.settingId = npc.transforms.varp;
        config.childrenIds = [...npc.transforms.children];
    }
    if (npc.unclickable) {
        config.clickable = false;
    }
    return config;
};
