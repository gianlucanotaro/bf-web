# SAM v1

SAM is a little-endian SuperAnim timeline with an image table followed by
frame commands. `parseSam(input, layout)` accepts an ArrayBuffer or a
Uint8Array view. The caller supplies the bounds layout, with `short` as the
default. Both layouts carry the same format version.

| Section | Encoding |
| --- | --- |
| Header | Magic u32 `0x2e53414d`, version u32 `1`, frame rate u8 |
| Bounds | Signed x, y, width, height in twentieths of a pixel. Four i16s for short or four i32s for wide |
| Images | i16 count. Per image, a string, i16 width and height, four i32 linear coefficients divided by 1,310,720, and two i16 offsets divided by 20 |
| Timeline | Positive i16 frame count. Each frame starts with a u8 flags field and contains removals, placements, updates and a label in that order, according to the flags |

Strings have an i16 byte length followed by UTF-8 bytes. Image references
are zero-based. Image names, labels and numeric data are returned directly
to the caller. The parser preserves fractional coordinates and row-major
linear terms in file coordinates.

| Frame flag | Payload |
| --- | --- |
| `0x01` | u8 count, then i16 active layer IDs to remove |
| `0x02` | u8 count, then a u16 layer descriptor and a u8 image index per placement. The low 11 bits are the layer ID |
| `0x04` | u8 count, then a u16 layer and transform descriptor and its payload per update. The low 10 bits are the active layer ID |
| `0x08` | One label string at the current zero-based frame |

An update replaces the linear transform and translation. The linear part is
identity by default, four i32 values divided by 65,536 when `0x1000` is set,
or an i16 angle in milliradians when `0x4000` is set. XY follows as two i16s
or, with `0x0800`, two i32s. Divide XY by 20 for pixels. With `0x2000`, four
trailing u8 values replace RGBA. Otherwise the existing color persists.

The active set starts empty and persists between frames. A new placement
starts with identity and opaque white. The native short-layout player ignores
a placement on an existing layer. In wide mode it replaces the image and
resets color to opaque white, retaining the transform. The parser retains
the original placement command in both layouts.
Layer IDs give ascending draw order. Frames expose the commands and the
resulting active layer count, including layers with zero alpha. Labels name
positions on the frame-rate timeline. Section playback and the choice of
normal or additive blending belong to the player. The native node sets
additive blending at runtime.

The parser rejects unknown versions and flags, invalid image or active-layer
references, incomplete records and trailing bytes. The version field supplies
no layout discriminator.
