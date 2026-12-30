# Cues and executors

An executor is a fader with buttons that plays what you stored: one look, or a list of cues.

**In this guide:** [Store](#store) · [Play](#play) · [The cue list](#the-cue-list) · [Times](#times) ·
[Tracking](#tracking) · [Set up an executor](#set-up-an-executor) · [Who wins](#who-wins)

![Eight executors and the grand master. The green ones are running](images/executors.webp)

There are two pages of eight with a fader (1 to 16), and two pages of sixteen that are only a button (101 to 132). Those are in the
window **Buttons**, in the layout **Playback**.

## Store

Set your values, press **Store** and tap the top of an executor. It keeps what you hold, and also looks and effects that are on
in the pools. Then press **Clear** twice.

If the executor has something in it already, the console asks:

<img src="images/store-cue.webp" width="420" alt="Add as a new cue, add to the cue, or replace it">

| Choice | What it does |
|---|---|
| **Add as a new cue** | At the end, or in between with a number such as 1.5 |
| **Add to cue** | Your values go into the cue that is running, or the last one. The rest of it stays |
| **Replace cue** | Only what you hold now is left in it |

When it says that there is **no dimmer in it**, the cue gives those fixtures a colour or a position and no light. They stay dark
unless another cue lights them. Set a dimmer and store with **Add to cue** when that was not the idea.

**Only this cue** keeps the cues after it as they are. See [Tracking](#tracking).

## Play

| Button | What it does |
|---|---|
| **▶** Go | Starts it, and goes to the next cue. After the last one it starts over |
| **■** Off | Fades it out |
| **⚡** Flash | On while you hold it, without a fade |
| Fader | Its level. Pulled up from zero it starts, and at zero it stops |

These are the usual three. You can [choose others](#set-up-an-executor).

At the right are the **grand master**, **blackout** and **All off**, which stops all executors, looks and effects. One press too
many? **Undo** brings back what ran.

On a keyboard **Space** is Go for the cue list that was started last.

## The cue list

Tap the top of an executor that has cues.

![The cue list, with cue 3 open](images/cues.webp)

- **▶** goes straight to that cue. Change names and fades in the list.
- The arrow at the end opens a cue: what it sets itself, and what comes from the cues before it.
- **✕** takes one value out, the bin takes out a fixture line.
- **Change it** opens the cue in [Blind](values.md#blind). Nothing on the lights changes until you press **Save the cue**.
- Type another number to move the cue.

## Times

The number in the list is the fade of the whole cue. Tap **s** beside it to change to beats. The clock opens the rest.

<img src="images/cue-times.webp" width="420" alt="The times of a cue: colour fades in half a second, everything else in two seconds">

A cue can have a **delay**, and a fade and delay **for each kind of value**. Dimmers can go down in another time than up. What
you leave empty goes with the whole cue.

If you press **▶** in the middle of a fade, the next cue goes on from where the light is.

How long an executor takes to go out is **It goes off in**, under its settings.

## Tracking

A value stays until a later cue changes it. If cue 1 sets the spots to full, they are at full in cue 2 and 3 as well, without
being stored there. So a change in cue 1 goes through to the end, or to the cue that sets it again.

| When you want | Do this |
|---|---|
| A change that stops here | Tick **Only this cue** when you store |
| A cue that never changes with the ones before it | Open it and press **Block: store all of it here** |
| To undo a block | **Take out what is the same as before** |
| To delete a cue without changing the later ones | Leave **keep the cues after it as they are** ticked |
| A cue that lets go of something | Use **Give back**, in the [menu beside Clear](values.md#clear), and store it |

## Set up an executor

Press the sliders button under the fader, or **Set up** on an empty one.

<img src="images/executor-setup.webp" width="420" alt="The settings of an executor">

### What an executor can be

| What it is | The fader |
|---|---|
| **Cues or a look** | Its level, or the speed or size of the effects in it |
| **Fade time** | The fade for one kind of value, or for everything |
| **Speed of all effects** | Normal in the middle, a quarter at the bottom, four times at the top |
| **Size of all effects** | From nothing to full |

### Buttons

An executor with a fader has one to four buttons. Besides the usual three there are:

| Button | What it does |
|---|---|
| **Go back** | The cue before |
| **On and off** | One tap on, one tap off |
| **Swap: only this while held** | On while held, and the light goes off everything else |
| **On while held, with fades** | A softer flash |
| **Tap tempo** | Sets the [tempo](show-day.md#tempo) |

Fixtures you never want to lose in a swap, such as front light: tick **Its fixtures stay lit when another executor swaps** on
the executor that has them.

### Move or copy one

Open its settings, press **Move it** or **Copy it**, and tap the executor where it goes. You can turn the page first, or type the number
and press Enter. To stop, tap the executor itself again or press **Esc**.

- **Move it** to a place that is used, and the two change places. What plays goes on, and events on the [timeline](timecode.md) go along.
- **Copy it** goes to an empty executor only. The copy has cues of its own, so a change in one leaves the other alone.
- Between an executor with a fader and one that is only a button, it gets the usual buttons of its new place, and its level goes to full.

A MIDI fader or a Stream Deck key belongs to the place, not to what is on it. After a move it plays what is there now.

### Lock one

**Locked** protects one executor from being stored over, changed, moved or deleted. It still plays. To lock the whole show, see
[Show day](show-day.md#lock-the-show).

## Who wins

From the top down:

1. [Parked](show-day.md#park-a-fixture) fixtures
2. What you hold yourself
3. Executors, looks and effects: **the latest one started is on top**, for dimmers too

Change this with **Priority** on an executor. **High** is over the others and **Low** is under them, whatever is started last.

**Nothing else dims it: the brightest wins** is for house light and front light. No other executor pulls its dimmers down. The
master, blackout, a swap and your own values still do.

**It goes off by itself.** An executor with one cue goes off when later ones have taken over everything it does, so old looks
don't pile up. Untick **Goes off when others have taken over all it does** for a look that should come back, such as front light after a
blinder. A list of cues stays on, unless you tick it.
