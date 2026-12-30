# The screen

**In this guide:** [The parts](#the-parts) · [What the colours mean](#what-the-colours-mean) · [Layouts](#layouts) ·
[Make your own layout](#make-your-own-layout) · [Clocks](#clocks) · [More screens](#more-screens) · [On a phone](#on-a-phone) ·
[On a touch screen](#on-a-touch-screen) · [Keys on the keyboard](#keys-on-the-keyboard)

## The parts

![The Busk layout](images/overview.webp)

| Part | What it is for |
|---|---|
| **Top bar** | The name of the show, what is sent to the lights, the layouts, the patch, the [lock](show-day.md#lock-the-show), the tempo and the menu **⋮** |
| **Groups** | Tap one to select its fixtures, and again to let go of them |
| **Stage** | Your rig as the audience sees it, with what every fixture does right now. Tap fixtures to select them |
| **Presets** | Looks, levels, colours, positions, gobos, beams, effects and fade times, each under a tab |
| **Values** | The values of the selected fixtures. Drag one sideways or upwards to turn it |
| **Executors** | Faders and buttons that play what you stored, eight on a page |
| **Command bar** | **Store**, **Edit**, **Delete**, **Clear**, **Undo**, **Blind**, and the [command line](command-line.md) |

**Store**, **Edit** and **Delete** wait for a target. Press one, then tap an executor, a group or a preset. Press it again,
or Escape, to change your mind. You can also hold or right-click a group or a preset for **Edit** and **Delete**.

The button **Sheet** above the stage shows the fixtures as a table with all their values.

## What the colours mean

They mean the same as on dot2 and grandMA3.

| Colour | Meaning |
|---|---|
| Yellow | Selected |
| Red | A value you hold yourself. It is over everything else until you **Clear** it |
| Green | Running, from an executor or a pool button |
| Purple | An effect |

The number under or beside a fixture is its level, in the colour of where it comes from.

## Layouts

Four layouts are ready. Choose one at the top. Changing the layout never changes the lights.

| Busk | Pools |
|---|---|
| ![Busk](images/overview.webp) | ![Pools: every kind of preset in a window of its own](images/layout-pools.webp) |
| Everything on one screen | A window for every kind of preset |
| **Program** | **Playback** |
| ![Program: the fixture sheet and large pools](images/layout-program.webp) | ![Playback: large faders and buttons](images/layout-playback.webp) |
| The fixture sheet, for building a show | Long faders, buttons and effects, for running one |

## Make your own layout

![Changing a layout: every window has a list, and buttons to split or remove it](images/layout-change.webp)

1. Press **+** beside the layouts and start from the one you see, or with one window. To change a layout that is there, press
   the pencil on its tab.
2. Choose what each window shows from its list.
3. The two buttons beside the list add a window to the right or below. **✕** takes one away.
4. Drag a window onto another one to swap them, and drag the lines between them to resize.
5. Give it a name and press **Done**. **Cancel** leaves everything as it was.

**Restore standard** brings the four standard layouts back and keeps your own. Layouts belong to the computer, not to the
show.

## Clocks

![Two clocks under the groups: the time of day, and the timecode](images/clocks.webp)

A layout can have as many clocks as you like, each with its own setup.

1. [Change a layout](#make-your-own-layout) and choose **Clock** from the list of a window.
2. Press the gear beside the list and choose **Time of day** or **Timecode**. The time of day can be with or without seconds, and
   with AM and PM.
3. Drag the lines around the window. The time grows with it.

The time of day is the one of the computer. A timecode clock shows the time of the [timeline](timecode.md), and under it whether timecode comes
in. It turns red when the timecode is lost. To start, stop or record, use the window called **Timecode** instead.

## More screens

**⋮ → Open another window** (Ctrl+N, or Cmd+N on a Mac) opens a second window with a layout of its own.

- The app opens the same windows in the same places next time. A window from a screen that is gone comes to the first screen.
- You can press **Store** in one window and tap the target in another.
- Closing a window closes only that one. Closing the last one asks if you want to quit.
- A button on a MIDI controller can [choose the layout](controllers.md#choose-what-a-control-does) of a window.

## On a phone

<img src="images/phone-presets.webp" width="260" alt="The console on a phone, with the presets under the stage"> <img src="images/phone-faders.webp" width="260" alt="The console on a phone, with the faders under the stage">

On a narrow screen the stage stays on top, and the parts under it are behind tabs. How to connect a phone is in
[Phones, tablets and other computers](controllers.md#phones-tablets-and-other-computers).

## On a touch screen

- Every finger works by itself: move several faders or values at once, and press keys while you hold a flash.
- A fader moves with your finger from where it is. It never jumps to where you touch it.
- One finger scrolls a list. Two fingers never zoom the screen, so they can't let go of a key by mistake.
- Hold a group or a preset for its menu.

## Keys on the keyboard

| Key | What it does |
|---|---|
| Escape | Puts away Store, Edit or Delete. When none of them is lit, it is **Clear** |
| Space | Go for the cue list that was started last |
| Numbers, + and - | Go to the [command line](command-line.md), wherever you tapped last |
| Ctrl+Z or Cmd+Z | Undo. With Shift, or Ctrl+Y, it is Redo |
| Arrow keys, on a value | One step up or down. Page Up and Page Down take ten |
| Delete, on a value | Lets go of it |
| Ctrl+N or Cmd+N | Opens another window |

The theme, light, dark or automatic, is at the top of the menu **⋮**.
