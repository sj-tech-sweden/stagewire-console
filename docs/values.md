# Select fixtures and set values

**In this guide:** [Select](#select) · [Set values](#set-values) · [Spread a value](#spread-a-value) ·
[Clear](#clear) · [Highlight](#highlight) · [Blind](#blind) · [Undo](#undo)

What you set goes to the lights at once, over everything that runs. The console holds it until you **Clear** it. On other
consoles this is called the programmer.

## Select

| To | Do this |
|---|---|
| Select one fixture | Tap it on the stage. Tap again to let go of it |
| Select several | Swipe over them, or drag a box around them from an empty place |
| Select a group | Tap the group. A second group is added to the first |
| Select all, or the others | **All** and **Invert** above the stage |
| Use numbers | Type `1 thru 8` or `group 2` on the [command line](command-line.md) |
| Let go of all | **Clear** |

**The order counts.** A selection is a row, in the order you picked it. Effects, spread values and new groups follow it.

### Selection tools

The button with three lines above the stage opens them.

![Every other spot is selected, with the selection tools above the stage](images/selection-tools.webp)

- **Every other**, **Every third** and **Half** take a part of the selection. Press again for the next part.
- **All** brings the whole selection back.
- **Order** puts it from left to right, by number, the other way round, from the middle out, or random.

## Set values

- **Tap a preset** for a level, a colour, a position and so on. This is the best way, because cues follow a preset when you
  [change it later](presets-and-effects.md#change-a-preset).
- **Turn a value** under the stage: drag it sideways or upwards, or use the wheel of the mouse.
- **Type a level** on the command line: `at 50`.

A value that belongs to the selected fixtures shows its number. Red means that you hold it. Fixtures with different values show
from and to, such as `40 to 100`.

A small arrow on a value opens a list of its ranges, for example the slots of a colour wheel. Heads with a prism, focus or
other channels have more values: press **Beam and others**, or open the Beam presets.

**How fast it goes** is set by the [fade times](presets-and-effects.md#fade-times), one for each kind of value.

## Spread a value

![Four pars from 100 down to 40 percent](images/spread.webp)

- **By typing:** `1 thru 4 at 100 thru 40`. For the middle: `at 20 thru 100 thru 20`.
- **By turning:** open the selection tools, press **Spread** and choose what stays. Then turn a value, such as pan for a fan of
  moving heads. Knobs on a controller do the same, until you switch Spread off.

## Clear

**Clear** works in steps: the first press lets go of the selection, the next one of your values.

The arrow beside it does less:

<img src="images/clear-part.webp" width="420" alt="The menu beside Clear, for one kind of value">

- **Clear** one kind of value, such as only the colour. With fixtures selected it goes for those, otherwise for all.
- **Give back** is for a cue. Stored in a cue, it says "from here on I no longer decide about this", so what runs underneath
  shows again.

Tap a value twice to let go of only that one.

> Effects and looks that you switched on in the pools are not values you hold. Tap them again to switch them off, or tap
> **Effects off**.

## Highlight

For finding and pointing fixtures. The torch above the stage makes the selected fixtures bright and white, whatever is running.

![One spot of six is highlighted and the others are dimmed](images/highlight.webp)

1. Select the fixtures and press the torch.
2. Press **›** and **‹** to go through them one by one. **Dim others** takes the rest down.
3. Point the head, then go to the next one. **All … again** brings the selection back.

Highlight is never stored. Your pan and tilt values are.

## Blind

Set up the next song while this one is on. Press **Blind**, and nothing you set reaches the lights.

![Blind is on: a blue bar says that what you set is not on the lights](images/blind.webp)

1. Press **Blind** and set your values. The stage shows how it would look.
2. **Store** as usual.
3. Press **Leave Blind**. If you still hold values, choose **Throw away** or **Bring to the lights**, with a time.

Executors go on working on the lights meanwhile. Take care with one thing: a changed preset or look changes the lights if
it is in use.

## Undo

**Undo** says what it takes back. The arrow beside it does it again.

<img src="images/undo.webp" width="420" alt="The last steps, newest first">

**Hold Undo** for the last 40 steps, from every screen. Tap one to go back to before it. Undo leaves the faders and fade times
where they are.
