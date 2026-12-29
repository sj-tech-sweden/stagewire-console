# Groups, presets, looks and effects

These are the buttons you busk with. A new show already has levels, colours, beams, effects and fade times in it.

**In this guide:** [Which one do I need?](#which-one-do-i-need) · [Groups](#groups) · [Presets](#presets) · [Looks](#looks) ·
[Effects](#effects) · [What a button does](#what-a-button-does) · [Fade times](#fade-times)

## Which one do I need?

| | Holds | Goes to |
|---|---|---|
| **Group** | A selection of fixtures, in an order | – |
| **Preset** | One kind of value: a colour, a position, a level | What you selected, or fixtures of its own |
| **Look** | Colours, positions, levels and effects together, per fixture | Its own fixtures. No selecting needed |
| **Effect** | A movement or a chase | What you selected, or fixtures of its own |
| **Cue** | The same as a look, on an [executor](cues-and-executors.md) with a fader, and one after the other | Its own fixtures |

## Groups

Select fixtures and press **New group**. To change one, press **Edit** and then the group.

![A group open for changes, with its fixtures in order](images/group.webp)

Add fixtures, take them out, put them in another order or give the group another name.

**Cues follow the group.** What you set after picking a group stays tied to it. Add a fixture to the group later, and it is in
those cues and looks too. This does not work for positions, which differ per fixture, or for fixtures you picked one by one.

## Presets

### Make one

1. Select fixtures and set the value, for example a colour.
2. Open the tab for that kind and press **New preset**.
3. Tick **Keep the … fixtures in it** if the button should work without selecting. Press **Save**, then **Clear** twice.

A **position** keeps a place for every fixture. The other kinds fit any fixture, as long as all of them had the same value.

### Change a preset

Set the new value, press **Store** and tap the preset. **Everything that uses it changes along**, in cues and looks too. That is
what makes presets worth using: at a new venue you correct "Singer" once, and every cue points right.

For its name, its button and its fixtures, press **Edit** and tap it.

## Looks

Set up the whole picture, open the tab **Looks** and press **New look**. One tap brings all of it, another tap takes it away.

![A look open for changes: what is in it, per fixture](images/look.webp)

Press **Edit** and tap the look to see what is in it. You can take values out there, or press **Change it on the stage**: its
values come into your hands, you change them with the usual tools and press **Save the look**.

## Effects

Select fixtures and tap an effect. Tap it again to stop it. **Effects off** stops every effect button, and takes effects off the
selected fixtures.

Press **Edit** and tap an effect to change it. You see it live, and it changes everywhere it is used. **Copy** makes a second
one to try things on.

![The Wave effect open for changes](images/effect.webp)

| Setting | What it does |
|---|---|
| **One round takes** | The speed, in seconds or in beats that follow the [tempo](show-day.md#tempo) |
| **Size** | How far it goes. For movement it is in degrees |
| **How much is on at once** | For chases, random and colour jumps |
| **Over the fixtures** | How far apart they are. **All at the same time** makes them do the same |
| **Direction** | Forwards, backwards, or back and forth |
| **Move together** | Two or more neighbours do the same |
| **Mirror** | Both sides move towards or away from the middle |

After you tapped an effect, its speed, size and spread are among the values under the stage as well.

### Make a new effect

Press **New effect** and choose a shape.

<img src="images/new-effect.webp" width="480" alt="The shapes: brightness, movement, colour and gobo">

### Effects with your own steps

**Own steps** goes through colours, levels, positions or gobos that you choose.

![An effect with three colours as its steps](images/effect-steps.webp)

- **From presets:** pick them one after the other under **Add a preset as a step**. A step made this way follows its preset.
- **From the stage:** press **Make steps on the stage**. Set a look, press **Add step**, set the next one, and press **Done**.

Tap a step to change how long it takes and how it gets there: a jump, or a fade over a part of the step. Positions are fixed
places, or a movement from where the heads point.

### Effects on LED bars and matrices

When the rig has fixtures with cells, an effect can run along them as **one long line**, do **the same on every fixture**, or
take **each fixture as one light**. On a matrix it goes from side to side, from top to bottom, or pixel by pixel. Single cells
can't be selected by hand.

## What a button does

Press **Edit** and tap a preset, look or effect. Under **When you tap it** choose:

| Choice | Good for |
|---|---|
| **Set it, as a value you can store** | Building cues. This is how colours and positions start out |
| **Tap for on, tap again for off** | Effects and looks. This is how those start out |
| **On while it is held** | A hit |

**It has its own fixtures** makes the button work without selecting: one tap on "Drums red", and the right fixtures are red.
Small signs on a button show when it is set up in another way than usual.

## Fade times

Each kind of value has a fade time of its own, so colours can take two beats while movement snaps.

<img src="images/fades.webp" width="420" alt="The fade times, with colour set to two beats">

1. Open the tab **Fades** and choose the kind at the top, or **All**.
2. Tap a time. **New time** makes your own.

Times in **beats** follow the tempo. A preset can have a fade time of its own under **Edit**, and an
[executor](cues-and-executors.md#what-an-executor-can-be) can be a fader for one.

These are for what you press live. A cue has [times of its own](cues-and-executors.md#times).
