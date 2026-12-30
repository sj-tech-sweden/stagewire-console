# Patch and output

The patch says which fixtures you have, what number and address they have, and where they hang. Open it with **Patch** at the
top or under **⋮**.

**In this guide:** [Add fixtures](#add-fixtures) · [Change fixtures](#change-fixtures) · [Send DMX](#send-dmx) ·
[Set up the stage](#set-up-the-stage) · [Shows and files](#shows-and-files)

![The patch, with one moving head open for changes](images/patch.webp)

## Add fixtures

1. Press **Add fixtures** and type a part of the name. Short names such as `adj` work too. Types that are in this show come first, then
   [your own](fixture-types.md#my-fixtures), then the library of more than 1,700 types.
2. Choose the **mode** that is set on the fixture. The text below says what the console controls on it.
3. Fill in how many there are and the first number. Several fixtures get 1, 2, 3 after the name.
4. Check the universe and address. The console suggests the next free place.
5. Choose the truss they hang on, or **Floor**.

Numbers can have gaps, and that helps: 1 to 8 for the pars and 101 to 106 for the spots, for example. Those are the numbers
you type on the [command line](command-line.md).

You can type a sum in number fields, such as `24+6`.

## Change fixtures

Click a row to open that fixture. Click with Shift for all the rows up to there, or with Ctrl (Cmd on a Mac) for one more.
What you change then goes for all of them.

| To | Do this |
|---|---|
| Move to another address | Fill in the universe and address and press **Set address**. With several fixtures it is **Address in a row** |
| Find free space | **Next free** |
| Keep a fixture without an address | **Unpatch** |
| Replace a broken fixture with another kind | **Change type**. Its cues, looks and groups stay |
| Set another mode | **Change type**, pick the same fixture again and choose the **Mode** |
| Correct a wrong channel list | **Edit type**, see [Fixture types](fixture-types.md) |
| See what each channel does | **Channels**, at the bottom |

When a new type or mode has more channels than there is room for, the console suggests a new address for every fixture that doesn't fit.
Nothing moves before you choose **Move them**. **Keep the addresses** changes the mode and lets the fixtures share channels, and **Cancel**
changes nothing. Remember to set the new addresses on the fixtures too.

Fixtures that share addresses get a warning. It is allowed, for fixtures that should always do the same.

**When a head moves the wrong way:** use **Turn pan the other way** or **Turn tilt the other way**, and set **Pan zero
points** to the side it faces. For an LED bar or a matrix that hangs the other way there is **Turned around** and **Upside
down**. Do this before you store positions.

## Send DMX

Tap the chip beside the name of the show, which says **Lights off** or what is being sent, or choose **⋮ → Lights and DMX**.

<img src="images/lights.webp" width="420" alt="The Lights dialog">

| Setting | What to choose |
|---|---|
| **Send DMX as** | **sACN** or **Art-Net**. The console sends 50 times a second |
| **Network** | The one your DMX nodes are on |
| **Only to this address** | Empty reaches every node: multicast for sACN, broadcast for Art-Net. Type an address to send to one node only |

**Universe 1 in the patch is Art-Net universe 0.** Many nodes count from 0 for Art-Net.

The setting is kept on this computer, not in the show. When the screen freezes or closes, the engine goes on sending. Only
quitting the app stops it.

## Set up the stage

Press the tools button above the stage, or choose **⋮ → Stage and trusses**.

![The stage with its panel: size, trusses and towers](images/stage.webp)

- Set the width and height of the stage, add trusses and towers, and give them the names you use.
- Fixtures move along with the truss they hang on.
- **Drag them** lets you drag fixtures and trusses on the picture. Press **Done** above the stage when you are ready.

The places are used for the picture, and to put a selection in order from left to right.

## Shows and files

| Under ⋮ | What it does |
|---|---|
| **New show** | An empty show with ready-made presets, and the patch open |
| **Save to a file** | A copy of the whole show, fixtures included, as `name.console.json` |
| **Open a show file** | Replaces the show that is open |
| **Earlier shows** | The last 20 shows that made place for another one. Open one to go on with it |
| **Rename the show** | The name at the top |

The console saves by itself while you work. If that fails, **Show not saved** comes up at the top. Tap it to save to a file.
When you open or start another show, the one before it is kept under **Earlier shows**, also after you quit the console.
