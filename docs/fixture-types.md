# Fixture types

When a fixture is not in the library, or its channels are wrong, make or correct it here.

**In this guide:** [Start](#start) · [Paste the channels from the manual](#paste-the-channels-from-the-manual) ·
[Channels by hand](#channels-by-hand) · [Cells: LED bars and matrices](#cells-led-bars-and-matrices) ·
[Colour wheels and other ranges](#colour-wheels-and-other-ranges) · [Try it on the real fixture](#try-it-on-the-real-fixture) ·
[Back to the library](#back-to-the-library) · [My fixtures](#my-fixtures)

![The fixture editor, with the ranges of a colour wheel](images/fixture-editor.webp)

## Start

- **A new type:** in the patch, press **Add fixtures**, then **Make your own type**. Or choose **⋮ → My fixtures → Make a
  fixture**.
- **Correct one that is patched:** click the fixture in the patch and press **Edit type**.
- **From QLC+:** choose **Open a QLC+ fixture file** and pick a `.qxf` file. All its modes come in, and the editor says what
  it left out.

Fill in the maker, the name and the name of the mode as it is shown on the fixture. **+ Mode** adds another mode.
If you delete a mode that fixtures in the show have, choose which mode they get instead.

## Paste the channels from the manual

This is the fastest way. Copy the channel table from the PDF, press **Paste a list** and paste it. The tables of all modes can
go in at once.

You can also type it in short:

```
1 Dimmer
2 Strobe
0-10 Open
11-255 Slow to fast
3-26 RGB
27 Colour wheel
```

- `3-26 RGB` fills in eight cells of red, green and blue. `8 x RGBW` works too.
- A line with values, such as `0-10 Open`, says what the channel above it does.

The editor says what it found, and nothing is replaced before you agree. Look through the list afterwards, because manuals
differ.

## Channels by hand

Press **+ Channel**, or choose channels in the list and change them above it. You can choose several at once, with Shift, Ctrl
or Cmd.

- **Does** says what the channel is: dimmer, red, pan, colour wheel and so on.
- **Belongs to** says which cell it is for, or the whole fixture.
- **Add fine channels** gives pan, tilt, dimmers, colours, zoom and focus a second channel for smooth movement.
- Channels the console does not know keep a value of their own. You can choose which.

The line at the top says how many of them fit in a universe, and how many fixtures use the type.

## Cells: LED bars and matrices

A cell is a part that lights up by itself.

1. Say how many there are **side by side** and in **rows**.
2. Say where number 1 is, and how the others follow. The picture shows the order.
3. Choose the channels of a cell, such as RGBW, and press **Fill in**.

[Effects](presets-and-effects.md#effects-on-led-bars-and-matrices) can then run along the cells.

## Colour wheels and other ranges

Choose the channel of a colour wheel, a prism, focus, or anything else that does different things at different values. Type its
ranges, or press **Paste from the manual** and use one line for each: `10-19 Red`.

**Give every slot of a colour wheel its colour.** A colour preset then turns the wheel to the nearest one. A slot with two
colours gets both.

A channel with a reset or a calibration on it can't be turned by accident. It is only set by choosing the range, and the
console asks first.

## Try it on the real fixture

When you opened the type from a patched fixture, switch on **Try it on fixture …**. That fixture then shows what is in the
editor. Pick cells in the picture to light only those, or choose a channel and drag its level.

It stops when you close the editor.

## Back to the library

A type from the library that you changed can be the way it was again. Click a fixture that uses it in the patch and press
**Reset type**, or press the round arrow beside it in **⋮ → My fixtures**. The patch says **Changed from the library** for these.

- Every fixture in the show that uses the type is reset, with all its modes. **Undo** takes that back.
- Your version goes away from My fixtures, so new fixtures get the library's too. Undo does not bring that back.
- A mode you added yourself stays, because the library has none like it. So does a type you gave another name.
- If the rig is in StageWire, the reset goes there with the next [sync](stagewire.md#keep-both-the-same). A version you shared
  under **Your own fixtures** in StageWire stays there, because others may use it.

## My fixtures

**⋮ → My fixtures** holds the types you made, for every show on this computer. What you save in the editor goes there too,
unless you untick it. A show keeps a copy of its own, so a show file always works on another computer.

When you are [connected to StageWire](stagewire.md#share-your-own-fixtures), you can send them there and get the ones others made.

**Save as QLC+ file** makes a `.qxf` file that QLC+ can open.
