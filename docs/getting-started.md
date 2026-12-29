# Getting started

From the download to your first look on the lights. It takes about ten minutes, and you can do everything except the last
step without any lights.

**In this guide:** [Install it](#1-install-it) · [Look around in the demo show](#2-look-around-in-the-demo-show) ·
[Patch your fixtures](#3-patch-your-fixtures) · [Send to the lights](#4-send-to-the-lights) ·
[Make a look and store it](#5-make-a-look-and-store-it) · [Save the show](#6-save-the-show)

## 1. Install it

Download the app from the [latest build](https://github.com/sj-tech-sweden/stagewire-console/releases/tag/try).

| Computer | File | The first time |
|---|---|---|
| Mac with an Apple chip (M1 or later) | `StageWire-Console-mac-arm64.dmg` | Open it and drag the app to Applications. macOS stops it once: go to **System Settings → Privacy & Security** and choose **Open Anyway**. Allow it on the local network when asked. |
| Mac with an Intel chip | `StageWire-Console-mac-x64.dmg` | The same. |
| Windows | `StageWire-Console-win-x64.exe` | Run it. If Windows warns, choose **More info**, then **Run anyway**. Allow it through the firewall when asked. |

The warnings come because the app is not signed with a certificate yet.

## 2. Look around in the demo show

The first start opens a demo show with 20 fixtures. Nothing is sent to any lights until you switch that on, so press
whatever you like.

![The Busk layout with the demo show: groups to the left, the stage in the middle, presets to the right, values and executors below](images/overview.webp)

Try this:

1. Press **▶** on **Par colours** at the bottom. Press it again for the next cue.
2. Tap the group **All spots** to the left, then a colour to the right. The colour goes to the spots, over what is running.
3. Press **Clear** twice. The first press lets go of the selection, the second one of your values, and the cue is back.

To get the demo back later, choose **Load the demo show** under **⋮**.

## 3. Patch your fixtures

Choose **⋮ → New show**. The patch opens by itself.

![The patch with the form for adding fixtures](images/add-fixtures.webp)

1. Type a part of the name under **Fixture type** and pick your fixture.
2. Choose the **mode** that is set on the fixture itself.
3. Say **how many** there are, and check the **universe** and **address** of the first one. The others follow in a row.
4. Choose where they hang, and press **Add**.

Leave **Make a group of them** on. It gives you a group to select them with. When everything is in, close the patch.

Is the fixture not in the library? [Make it yourself](fixture-types.md). Is the rig in StageWire already?
[Bring it in from there](stagewire.md) instead.

## 4. Send to the lights

Tap the chip that says **Lights off** at the top.

<img src="images/lights.webp" width="420" alt="The Lights dialog, sending one universe as sACN">

1. Choose **sACN** or **Art-Net**, whichever your node listens to.
2. Choose the **network** that the node is on.
3. Leave **Only to this address** empty to reach every node, or type the address of one.

The last line says how much is being sent. More about this is in [Patch and output](patch.md#send-dmx).

> **Try one fixture first.** The console has not been used on real lights yet. USB DMX adapters do not work with it.

## 5. Make a look and store it

This is the way of working that everything else builds on: **select, set, store**.

![Four selected heads in blue. The yellow rings are the selection, the red values are what you have set](images/first-look.webp)

1. **Select.** Tap the group, or fixtures on the stage. They get a yellow ring.
2. **Set.** Under **Dimmer** tap **Full**, and under **Colour** tap **Blue**. What you hold yourself is red.
3. **Store.** Press **Store**, then the top of an empty executor. Give it a name.
4. **Let go.** Press **Clear** twice. The lights go out, because nothing holds them any more.
5. **Play.** Press **▶** on the executor. Your look fades in, and its fader dims it.

![The same look, now played by executor 1](images/first-look-running.webp)

Store again on the same executor to add a second cue. From then on **▶** goes from cue to cue.

## 6. Save the show

The console saves the show by itself, all the time, and opens it again next time. Before a show, keep a copy as well:
**⋮ → Save to a file**. The file holds everything, fixtures included, and opens on any computer with the console.

## Where to go next

- [The screen](screen.md): what the colours mean, and how to arrange the windows
- [Values](values.md): more ways to select and set
- [Presets, looks and effects](presets-and-effects.md): what you need for busking
- [Show day](show-day.md): what to check before the doors open
