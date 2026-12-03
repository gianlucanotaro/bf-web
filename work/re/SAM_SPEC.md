# SuperAnim SAM v1

## Reader evidence

The ELF was inspected as data using the local disassembler. The initial
symbol search finds the SAM-supporting-file helper. The decoder lives under
`SuperAnim`.

```sh
.venv/bin/python -I scripts/re/fn.py work/extracted/lib/arm64-v8a/libgame.so 'Sam' --list
.venv/bin/python -I scripts/re/fn.py work/extracted/lib/arm64-v8a/libgame.so 'LoadSuperAnimMainDef|SuperAnim::BufferReader::Read|IncAnimFrameNum' --max 12
.venv/bin/python -I scripts/re/fn.py work/extracted/lib/arm64-v8a/libgame.so 'GetSuperAnimHandler|IterateAnimObjDrawInfo|PlayBySection|SuperAnimNode::draw\(|SuperAnimNode::setBlendAdd' --max 12
```

Addresses below refer to the ARM64 build's virtual addresses. The main
decoder is `SuperAnim::SuperAnimDefMgr::LoadSuperAnimMainDef` at `0xfefdc4`.
The buffer reader assembles little-endian values in `ReadShort` at
`0xfef87c` and `ReadLong` at `0xfef958`. The latter reads four bytes and
sign-extends its result. `ReadString` at `0xfefb08` reads a signed
16-bit length followed by that many bytes. The parser interprets the
observed strings as UTF-8.

## Header and bounds

At `0xff008c` and `0xff00a8` the loader checks the u32 magic
`0x2e53414d` and u32 version `1`. A u8 frame rate follows at offset 8.
The external loader mode in argument `w2` selects four signed bounds fields
in x, y, width, height order. Mode 2 reads i32 at `0xff0228–0xff0284`.
The short branch assembles four i16 values at `0xff02a0–0xff05ac`. Both
branches divide by 20 and truncate to native integer storage. The parser
keeps the wire precision in pixels. The two layouts share the header, so
the parser takes an explicit layout argument and defaults to short.

## Timing and labels

The frame rate decoded at `0xff01bc` supplies the timeline rate.
`IncAnimFrameNum` at `0xfee760` advances a fractional frame cursor by
elapsed time times the rate and the playback speed multiplier.
`0xff0e8c–0xff0edc` reads the signed frame count, rejects zero, and
allocates one entry per frame. An empty flag byte still consumes one
frame. Labels carry no duration payload. The loader associates each label
with the current frame index at `0xff1e34–0xff1f98`. For mode 2 it sorts
label records and computes inclusive endpoints using the next label frame
minus one and the last frame at `0xff22c4–0xff2374`. `PlayBySection`
at `0xfeec84` uses section selection to drive playback. The parser
preserves label events in stream order. Names such as start, loop and
delete are strings supplied to the playback code.

## Transforms and image references

The signed image count at `0xff0680–0xff06b8` precedes image records.
Each contains a filename, signed i16 width and height, four signed i32
matrix coefficients, then signed i16 x and y offsets. The loader reads the
filename and size at `0xff0768–0xff095c`, divides the linear terms by
`20 * 65536` at `0xff0960–0xff09b4`, and divides the offsets by 20 at
`0xff0a80–0xff0b74`. It resolves the image through
`LoadSuperAnimSprite` at `0xff0d18`.

An update's descriptor supplies the low ten bits of the layer ID and the
following encoding flags.

| Descriptor bit | Meaning | Reader evidence |
| --- | --- | --- |
| `0x1000` | Four i32 linear coefficients divided by 65,536 | `0xff18bc`, `0xff1920–0xff197c` |
| `0x4000` | Signed i16 angle divided by 1,000, in radians | `0xff18c4`, `0xff19e0–0xff1a14` |
| `0x0800` | Signed i32 XY instead of signed i16 XY. Divide either by 20 | `0xff1a18–0xff1c74` |
| `0x2000` | Four u8 RGBA channels. An absent color payload leaves the current color in place | `0xff1c78–0xff1e18` |

The native update resets the linear part to identity before loading
matrix or rotation data. The parser exposes the matrix coefficients and
translation in file coordinates. The native reader negates the matrix's
off-diagonal terms in its internal convention and constructs the rotation
with the corresponding sine signs. `IterateAnimObjDrawInfo` at
`0xfee35c` composes image-local and layer transforms for drawing.

## Frame and layer commands

Each frame starts with flags. The blocks occur in the order below and
their counts are u8. Layers persist across frames and the renderer
receives objects in ascending layer ID order via the native ordered map
traversal at `0xff1fbc–0xff20b0`.

| Frame flag | Block | Reader evidence |
| --- | --- | --- |
| `0x01` | Remove a counted list of signed i16 layer IDs | `0xff1068–0xff125c` |
| `0x02` | Place a counted list of layers. Each entry has a u16 descriptor whose low 11 bits are the layer ID, then a u8 image-table index | `0xff1260–0xff1730` |
| `0x04` | Update a counted list of existing layers with their transform and optional color | `0xff1730–0xff1e30` |
| `0x08` | Read one length-prefixed label at this frame | `0xff1e34–0xff1fbc` |

New placements initialize an identity matrix and opaque white. The short
branch consumes the placement but skips the existing map entry at
`0xff1528–0xff156c`. The wide reuse path changes the image and resets
the color while retaining the matrix at `0xff154c–0xff155c` and
`0xff16bc–0xff1714`. The parser preserves repeated placement records
and counts each active layer once. An update or removal targeting an absent layer and a
placement targeting a missing image are rejected. The parser requires
full consumption and rejects flags outside the supported profile rather
than attempting to recover alignment.

## Blend modes

The supported stream has no per-layer blend payload. The original
`SuperAnimNode::setBlendAdd` at `0xfed874` sets a node flag.
`SuperAnimNode::draw` at `0xfed338–0xfed354` selects
`GL_ONE, GL_ONE_MINUS_SRC_ALPHA` by default or `GL_ONE, GL_ONE` for
additive drawing. The web player will need the effect caller's blend
choice.

## Corpus and open variants

| Example | Bounds | Images | Frames | Sum of active layers |
| --- | --- | ---: | ---: | ---: |
| Battle slash hit | Short | 3 | 81 | 732 |
| Brave Burst front | Short | 2 | 72 | 195 |
| Summon acquisition | Short | 9 | 84 | 675 |
| UI info button | Short | 2 | 240 | 720 |
| Unit animation | Wide | 35 | 339 | 797 |

The fixture scanner counted every frame and active layer independently for
4,398 files across both local roots. It found one structurally valid
layout per file. The production parser also rejects a one-byte-short
copy of each file.

The variant investigation stopped after both native bounds widths
accounted for the full corpus. The loader checks mode 1 on the short path,
but its caller contract and any playback distinctions remain open. No other
version or unknown flag combination was required by the corpus. The
profile rejects unknown flags, including simultaneous matrix and rotation,
pending evidence for their intended use. The general asset-to-layout
selection policy still needs native caller tracing before wiring the
renderer. Label-driven looping, section callbacks and scene-specific
blend selection are playback work.
