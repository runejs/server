/**
 * Whether a model is in the layout the 435 client reads (Model's constructor): an 18-byte footer of counts, flags and
 * section lengths, and sections that add up to the file exactly. A model in a newer layout (whose file ends in FF FF)
 * or one whose sections do not add up is named with the reason; the client would misread it.
 */
export const modelProblem = (model: Buffer): string | null => {
    if (model.length < 18) {
        return `${model.length} bytes, less than its footer`;
    }
    if (model[model.length - 2] === 0xff && model[model.length - 1] === 0xff) {
        return 'a newer model layout (it ends in FF FF), which the 435 client cannot read';
    }
    const footer = model.length - 18;
    const vertices = model.readUInt16BE(footer);
    const faces = model.readUInt16BE(footer + 2);
    const texturedFaces = model[footer + 4];
    const hasFaceTypes = model[footer + 5] === 1;
    const priority = model[footer + 6];
    const hasFaceAlphas = model[footer + 7] === 1;
    const hasFaceSkins = model[footer + 8] === 1;
    const hasVertexSkins = model[footer + 9] === 1;
    const [x, y, z, faceIndices] = [10, 12, 14, 16].map(at => model.readUInt16BE(footer + at));
    const sections =
        vertices +
        faces +
        (priority === 255 ? faces : 0) +
        (hasFaceSkins ? faces : 0) +
        (hasFaceTypes ? faces : 0) +
        (hasVertexSkins ? vertices : 0) +
        (hasFaceAlphas ? faces : 0) +
        faceIndices +
        faces * 2 +
        texturedFaces * 6 +
        x +
        y +
        z;
    return sections === footer ? null : `its sections add up to ${sections} bytes before its footer, but it has ${footer}`;
};
