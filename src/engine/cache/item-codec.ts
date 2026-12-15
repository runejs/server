import { ByteBuffer } from '@runejs/common';

/*
 * The 435 item definition codec, mirroring the client's ItemDefinitionLoader opcode for opcode. Ported from the
 * item-store fork of @runejs/filestore (whose npm 0.17.0 encoder writes unset opcodes as undefined, always writes
 * ten stack slots, never writes opcodes 92/93, and whose decoder aliases every colour pair to one array).
 */

/**
 * Contains game client need-to-know level information about a single game item.
 *
 * A field is set only when the item's file carries the opcode for it; the client's defaults apply otherwise
 * (name "null", value 1, zoom 2000, rotations 0, resize 128, ambient and contrast 0, team 0, ground options
 * "Take" in the third slot, inventory options "Drop" in the fifth, models -1). `encodeItemFile` writes only
 * the fields that are set, so an item decodes, encodes and decodes to the same definition.
 */
export class ItemConfig {
    gameId: number;
    name: string | null = null;
    stackable?: boolean;
    value?: number;
    members?: boolean;
    /**
     * The five ground (right-click on the floor) options. A slot the file spells "Hidden" reads as null, as
     * it does in the client.
     */
    worldOptions?: (string | null)[];
    /**
     * The five inventory options, as written. The client keeps a "Hidden" here as text.
     */
    widgetOptions?: (string | null)[];
    tradable?: boolean;
    teamId?: number;
    replacedColors?: [number, number][]; // [ originalColor, newColor ][]
    replacedTextures?: [number, number][];
    bankNoteId?: number;
    bankNoteTemplate?: number;
    stackableAmounts?: number[];
    stackableIds?: number[];

    /**
     * 2d modelling information for this item.
     */
    model2d: {
        widgetModel?: number;
        zoom?: number;
        rotationX?: number;
        rotationY?: number;
        rotationZ?: number;
        offsetX?: number;
        offsetY?: number;
    } = {};

    /**
     * 3d modelling information for this item. -1 is the client's "no model".
     */
    model3d: {
        maleModels: [number, number, number];
        maleHeadModels: [number, number];
        maleModelOffset?: number;
        femaleModels: [number, number, number];
        femaleHeadModels: [number, number];
        femaleModelOffset?: number;
    } = {
        maleModels: [-1, -1, -1],
        maleHeadModels: [-1, -1],
        femaleModels: [-1, -1, -1],
        femaleHeadModels: [-1, -1],
    };

    /**
     * Additional rendering details. `contrast` is the stored byte; the client multiplies it by five.
     */
    rendering: {
        resizeX?: number;
        resizeY?: number;
        resizeZ?: number;
        ambient?: number;
        contrast?: number;
    } = {};
}

/**
 * The order `encodeItemFile` writes opcodes in when none is given. The 435 cache itself uses no fixed order.
 */
export const ITEM_OPCODE_ORDER: number[] = [
    1, 2, 4, 5, 6, 7, 8, 11, 12, 16, 23, 24, 25, 26, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 65, 78, 79, 90, 91, 92, 93, 95, 97, 98,
    100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115,
];

const isSet = <T>(value: T | undefined | null): value is T => value !== undefined && value !== null;

export const encodeItemFile = (item: ItemConfig, opcodeOrder: number[] = ITEM_OPCODE_ORDER): Buffer => {
    const buffer = new ByteBuffer(5000);
    const { model2d, model3d, rendering } = item;

    const writeShort = (opcode: number, value: number | undefined): void => {
        if (isSet(value)) {
            buffer.put(opcode, 'BYTE');
            buffer.put(value, 'SHORT');
        }
    };
    const writeModel = (opcode: number, value: number): void => {
        if (value !== -1) {
            buffer.put(opcode, 'BYTE');
            buffer.put(value, 'SHORT');
        }
    };
    const writeFlag = (opcode: number, value: boolean | undefined): void => {
        if (value) {
            buffer.put(opcode, 'BYTE');
        }
    };
    const writeOption = (opcode: number, options: (string | null)[] | undefined, slot: number): void => {
        const option = options?.[slot];
        if (isSet(option)) {
            buffer.put(opcode, 'BYTE');
            buffer.putString(option);
        }
    };
    const writePairs = (opcode: number, pairs: [number, number][] | undefined): void => {
        if (pairs) {
            buffer.put(opcode, 'BYTE');
            buffer.put(pairs.length, 'BYTE');
            for (const [from, to] of pairs) {
                buffer.put(from, 'SHORT');
                buffer.put(to, 'SHORT');
            }
        }
    };

    for (const opcode of opcodeOrder) {
        if (opcode === 1) {
            writeShort(1, model2d.widgetModel);
        } else if (opcode === 2) {
            if (item.name !== null && item.name !== undefined) {
                buffer.put(2, 'BYTE');
                buffer.putString(item.name);
            }
        } else if (opcode === 4) {
            writeShort(4, model2d.zoom);
        } else if (opcode === 5) {
            writeShort(5, model2d.rotationX);
        } else if (opcode === 6) {
            writeShort(6, model2d.rotationY);
        } else if (opcode === 7) {
            writeShort(7, model2d.offsetX);
        } else if (opcode === 8) {
            writeShort(8, model2d.offsetY);
        } else if (opcode === 11) {
            writeFlag(11, item.stackable);
        } else if (opcode === 12) {
            if (isSet(item.value)) {
                buffer.put(12, 'BYTE');
                buffer.put(item.value, 'INT');
            }
        } else if (opcode === 16) {
            writeFlag(16, item.members);
        } else if (opcode === 23) {
            if (model3d.maleModels[0] !== -1) {
                buffer.put(23, 'BYTE');
                buffer.put(model3d.maleModels[0], 'SHORT');
                buffer.put(model3d.maleModelOffset ?? 0, 'BYTE');
            }
        } else if (opcode === 24) {
            writeModel(24, model3d.maleModels[1]);
        } else if (opcode === 25) {
            if (model3d.femaleModels[0] !== -1) {
                buffer.put(25, 'BYTE');
                buffer.put(model3d.femaleModels[0], 'SHORT');
                buffer.put(model3d.femaleModelOffset ?? 0, 'BYTE');
            }
        } else if (opcode === 26) {
            writeModel(26, model3d.femaleModels[1]);
        } else if (opcode >= 30 && opcode < 35) {
            writeOption(opcode, item.worldOptions, opcode - 30);
        } else if (opcode >= 35 && opcode < 40) {
            writeOption(opcode, item.widgetOptions, opcode - 35);
        } else if (opcode === 40) {
            writePairs(40, item.replacedColors);
        } else if (opcode === 41) {
            writePairs(41, item.replacedTextures);
        } else if (opcode === 65) {
            writeFlag(65, item.tradable);
        } else if (opcode === 78) {
            writeModel(78, model3d.maleModels[2]);
        } else if (opcode === 79) {
            writeModel(79, model3d.femaleModels[2]);
        } else if (opcode === 90) {
            writeModel(90, model3d.maleHeadModels[0]);
        } else if (opcode === 91) {
            writeModel(91, model3d.femaleHeadModels[0]);
        } else if (opcode === 92) {
            writeModel(92, model3d.maleHeadModels[1]);
        } else if (opcode === 93) {
            writeModel(93, model3d.femaleHeadModels[1]);
        } else if (opcode === 95) {
            writeShort(95, model2d.rotationZ);
        } else if (opcode === 97) {
            writeShort(97, item.bankNoteId);
        } else if (opcode === 98) {
            writeShort(98, item.bankNoteTemplate);
        } else if (opcode >= 100 && opcode < 110) {
            const slot = opcode - 100;
            const stackId = item.stackableIds?.[slot];
            if (isSet(stackId)) {
                buffer.put(opcode, 'BYTE');
                buffer.put(stackId, 'SHORT');
                buffer.put(item.stackableAmounts?.[slot] ?? 0, 'SHORT');
            }
        } else if (opcode === 110) {
            writeShort(110, rendering.resizeX);
        } else if (opcode === 111) {
            writeShort(111, rendering.resizeY);
        } else if (opcode === 112) {
            writeShort(112, rendering.resizeZ);
        } else if (opcode === 113) {
            if (isSet(rendering.ambient)) {
                buffer.put(113, 'BYTE');
                buffer.put(rendering.ambient, 'BYTE');
            }
        } else if (opcode === 114) {
            if (isSet(rendering.contrast)) {
                buffer.put(114, 'BYTE');
                buffer.put(rendering.contrast, 'BYTE');
            }
        } else if (opcode === 115) {
            if (isSet(item.teamId)) {
                buffer.put(115, 'BYTE');
                buffer.put(item.teamId, 'BYTE');
            }
        }
    }

    buffer.put(0, 'BYTE');

    return Buffer.from(buffer.subarray(0, buffer.writerIndex));
};

export const decodeItemFile = (gameId: number, file: Buffer): ItemConfig => {
    const itemConfig = new ItemConfig();

    const buffer = ByteBuffer.fromNodeBuffer(Buffer.from(file));
    itemConfig.gameId = gameId;

    const readSignedShort = (): number => {
        const value = buffer.get('SHORT', 'UNSIGNED');
        return value > 32767 ? value - 65536 : value;
    };

    while (buffer.readable > 0) {
        const opcode = buffer.get('BYTE', 'UNSIGNED');
        if (opcode === 0) {
            break;
        }

        if (opcode === 1) {
            itemConfig.model2d.widgetModel = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 2) {
            itemConfig.name = buffer.getString();
        } else if (opcode === 4) {
            itemConfig.model2d.zoom = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 5) {
            itemConfig.model2d.rotationX = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 6) {
            itemConfig.model2d.rotationY = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 7) {
            itemConfig.model2d.offsetX = readSignedShort();
        } else if (opcode === 8) {
            itemConfig.model2d.offsetY = readSignedShort();
        } else if (opcode === 10) {
            // A short the client reads and discards; no item in this revision carries it.
            buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 11) {
            itemConfig.stackable = true;
        } else if (opcode === 12) {
            itemConfig.value = buffer.get('INT');
        } else if (opcode === 16) {
            itemConfig.members = true;
        } else if (opcode === 23) {
            itemConfig.model3d.maleModels[0] = buffer.get('SHORT', 'UNSIGNED');
            itemConfig.model3d.maleModelOffset = buffer.get('BYTE', 'UNSIGNED');
        } else if (opcode === 24) {
            itemConfig.model3d.maleModels[1] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 25) {
            itemConfig.model3d.femaleModels[0] = buffer.get('SHORT', 'UNSIGNED');
            itemConfig.model3d.femaleModelOffset = buffer.get('BYTE', 'UNSIGNED');
        } else if (opcode === 26) {
            itemConfig.model3d.femaleModels[1] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode >= 30 && opcode < 35) {
            if (!itemConfig.worldOptions) {
                itemConfig.worldOptions = new Array(5).fill(null);
            }

            const option = buffer.getString();
            itemConfig.worldOptions[opcode - 30] = option.toLowerCase() === 'hidden' ? null : option;
        } else if (opcode >= 35 && opcode < 40) {
            if (!itemConfig.widgetOptions) {
                itemConfig.widgetOptions = new Array(5).fill(null);
            }

            itemConfig.widgetOptions[opcode - 35] = buffer.getString();
        } else if (opcode === 40) {
            const colorCount = buffer.get('BYTE', 'UNSIGNED');
            itemConfig.replacedColors = [];
            for (let colorIndex = 0; colorIndex < colorCount; colorIndex++) {
                itemConfig.replacedColors.push([buffer.get('SHORT', 'UNSIGNED'), buffer.get('SHORT', 'UNSIGNED')]);
            }
        } else if (opcode === 41) {
            const textureCount = buffer.get('BYTE', 'UNSIGNED');
            itemConfig.replacedTextures = [];
            for (let textureIndex = 0; textureIndex < textureCount; textureIndex++) {
                itemConfig.replacedTextures.push([buffer.get('SHORT', 'UNSIGNED'), buffer.get('SHORT', 'UNSIGNED')]);
            }
        } else if (opcode === 65) {
            itemConfig.tradable = true;
        } else if (opcode === 78) {
            itemConfig.model3d.maleModels[2] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 79) {
            itemConfig.model3d.femaleModels[2] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 90) {
            itemConfig.model3d.maleHeadModels[0] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 91) {
            itemConfig.model3d.femaleHeadModels[0] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 92) {
            itemConfig.model3d.maleHeadModels[1] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 93) {
            itemConfig.model3d.femaleHeadModels[1] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 95) {
            itemConfig.model2d.rotationZ = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 97) {
            itemConfig.bankNoteId = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 98) {
            itemConfig.bankNoteTemplate = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode >= 100 && opcode < 110) {
            if (!itemConfig.stackableIds) {
                itemConfig.stackableAmounts = new Array(10);
                itemConfig.stackableIds = new Array(10);
            }
            itemConfig.stackableIds[opcode - 100] = buffer.get('SHORT', 'UNSIGNED');
            itemConfig.stackableAmounts![opcode - 100] = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 110) {
            itemConfig.rendering.resizeX = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 111) {
            itemConfig.rendering.resizeY = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 112) {
            itemConfig.rendering.resizeZ = buffer.get('SHORT', 'UNSIGNED');
        } else if (opcode === 113) {
            itemConfig.rendering.ambient = buffer.get('BYTE');
        } else if (opcode === 114) {
            itemConfig.rendering.contrast = buffer.get('BYTE');
        } else if (opcode === 115) {
            itemConfig.teamId = buffer.get('BYTE', 'UNSIGNED');
        } else {
            throw new Error(`Unknown item opcode ${opcode} in item ${gameId}.`);
        }
    }

    return itemConfig;
};
