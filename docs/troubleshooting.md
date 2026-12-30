# Troubleshooting

**In this guide:** [No light](#no-light) · [The wrong light](#the-wrong-light) · [The app](#the-app) ·
[Controllers and devices](#controllers-and-devices) · [StageWire](#stagewire) · [Report a problem](#report-a-problem)

## No light

Go down this list. The first ones are the most common.

1. **Is the console sending?** The chip at the top is green and says **sACN** or **Art-Net**. If it says **Lights off**, tap it and
   [choose how to send](patch.md#send-dmx). If it says **Lights: problem**, tap it to read what is wrong.
2. **Is anything on in the console?** The stage shows levels. If they are 0, look at the grand master, blackout and the executor.
3. **Is it the right network?** Choose the network of the DMX node in the same window. Wi-Fi and cable are separate choices.
   When the computer gets another address on the same network, the console goes on by itself.
4. **Is it the right universe?** Universe 1 in the patch is **Art-Net universe 0**.
5. **Does multicast get through?** Type the address of the node under **Only to this address** and try again.
6. **Does the computer allow it?**
   - Windows: allow StageWire Console through the firewall, for the kind of network you are on.
   - Mac: see [A Mac lets nothing out](#a-mac-lets-nothing-out).
7. **Is the fixture set as in the patch?** The same address and the same mode.

USB DMX adapters are not supported. You need a node for sACN or Art-Net.

### A Mac lets nothing out

macOS 15 and later only let an app reach the lights when you allow it. **Lights: problem** with "No route to host" often means that it is blocked.
Try these in order:

1. Open **System Settings → Privacy & Security → Local Network** and switch on StageWire Console.
2. Is it on already? Switch it off and on again. macOS can block an app after a restart although the switch is on.
3. Quit the console, restart the Mac, and do step 2 again. From macOS 27.2 you can also remove the console from that list, and it asks again.
4. In a hurry, quit the console and start it from the app **Terminal**. Apple says that what is started there needs no permission. Paste this line,
   press Enter, and leave Terminal open:

       "/Applications/StageWire Console.app/Contents/MacOS/StageWire Console"

These come from Apple's documents and other people's reports. The console itself has not been through them on a real rig yet.

## The wrong light

| What you see | Try |
|---|---|
| Colours are mixed up, or the head does strange things | The mode in the patch is not the one on the fixture. Change it with **Change type** |
| Every fixture is one step off | The address in the patch, or on the fixture |
| Pan or tilt goes the wrong way | [Turn it around](patch.md#change-fixtures) in the patch |
| A colour preset does nothing on a head with a colour wheel | [Give the wheel its colours](fixture-types.md#colour-wheels-and-other-ranges) |
| The light doesn't follow an executor | You hold a value: press **Clear** twice. Or the fixture is parked |
| An executor went off by itself | Later ones took over all it did. [That can be switched off](cues-and-executors.md#who-wins) |
| A change in one cue changed later ones | That is [tracking](cues-and-executors.md#tracking). Undo, and tick **Only this cue** |

## The app

**The computer won't open it.** It is not signed yet. See [Install it](getting-started.md#1-install-it).

**"The lighting engine did not start".** The console waits up to a minute and a half for it, because a virus scanner can make the first start slow. Open the
console again. If that does not help, another program may use port 7790. The message says where the log is.

**"Show not saved" at the top.** The disk is full, or the console may not write there. Tap the message and save to a file at once.

**"The last show can't be read".** The console opened the show from the last good start, and kept the damaged one beside it as
`show.damaged.json`. Open your own copy with **⋮ → Open a show file** if you have one.

**Where the show is kept:**

| | Folder |
|---|---|
| Mac | `~/Library/Application Support/StageWire Console/show` |
| Windows | `%APPDATA%\StageWire Console\show` |

Shows that made place for another one are in the folder `earlier` there.

## Controllers and devices

| What you see | Try |
|---|---|
| The MIDI controller says **Taken** | Another program uses it. Close that one, and it works a moment later |
| The X-Touch Compact works, but nothing lights up or moves | Another **MIDI channel** in the window for MIDI controllers |
| A fader does nothing at first | Without motors it takes over when it passes the level on the screen |
| A phone can't open the address | It has to be on the network you chose. Allow the console through the firewall |
| "That code does not work any more" | A code works once, for five minutes. Press **Add a device** again |
| Sound timecode is not found, or it is the wrong one | Choose the channel yourself. By itself the console only looks at channels 1 to 16. See [Timecode](timecode.md#sound-timecode-choose-the-input-and-channel) |
| A sound card is not in the list on Windows | The console can't use ASIO. Set Dante Virtual Soundcard to WDM |
| Sound timecode has no level on a Mac | Allow the microphone for StageWire Console, under **Privacy & Security** |

## StageWire

| What you see | Try |
|---|---|
| It does not connect | The address should be the one you use in the browser. Update StageWire if it is an old version |
| My changes are not sent | Your account has to be a manager or an admin, and StageWire a version that can take them |
| The 3D view stays dark | Turn on **Live light** there. Your account has to be a manager or an admin |
| The 3D view says that a fixture has no 3D layout | Open **⋮ → StageWire** in the console and press **Send to StageWire** or **Sync** |
| A fixture has no channels | Choose its type in the patch |

## Report a problem

[Make an issue](https://github.com/sj-tech-sweden/stagewire-console/issues). Say what you did, what you expected and what happened, and
which version you have. It is at the end of the **⋮** menu. Add these files if you can:

- **The log**, `engine.log`. It says why the engine stopped, also when it came back by itself. When it gets long, the older part is in
  `engine.before.log` beside it. It is in `%APPDATA%\StageWire Console` on Windows, and in `~/Library/Application Support/StageWire Console` on a Mac.
- **Your show file.** It holds the whole rig and all cues, so leave it out if those are private.
