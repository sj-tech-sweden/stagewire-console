# Controllers and other devices

**In this guide:** [MIDI controllers](#midi-controllers) · [Stream Deck with Companion](#stream-deck-with-companion) ·
[Phones, tablets and other computers](#phones-tablets-and-other-computers)

> None of this has been tried with the real hardware yet. MIDI was tested with a pretended X-Touch Compact, and the Stream Deck
> module with Companion but without a Stream Deck.

## MIDI controllers

Plug the controller in and choose **⋮ → MIDI controllers**. It shows up by itself.

<img src="images/midi.webp" width="480" alt="The X-Touch Compact in the list of MIDI controllers">

### X-Touch Compact

It works when you plug it in, in its **standard** mode. Motor faders and button lights follow the show.

| Control | What it does |
|---|---|
| Faders 1 to 8, main fader | The executors on the page, the grand master |
| Button rows 1, 2 and 4 | The first three buttons of each executor |
| Button row 3 | Selects groups 1 to 8 |
| Knobs over the faders | Dimmer, pan, tilt, red, green, blue, zoom, strobe of the selected fixtures |
| First two knobs at the right | Speed and size of all effects |
| Main button, rewind, fast forward, loop, stop | Blackout, page back, page forward, tap tempo, clear |

Layers A and B do the same. If the faders and lights don't move, try another **MIDI channel** at the bottom of the window.

### Other controllers

Switch on **Use it**. The controller has no setup yet, so choose what its controls do.

### Choose what a control does

1. Open the window and move a fader, turn a knob or press a button.
2. Choose under **What it does**: an executor fader or button, a value, a group, a preset, a layout, undo, highlight, blackout and more.
3. For a knob, choose what kind it is if it jumps or turns the wrong way.

**Everything it does** shows the whole list. The setup is kept on this computer, not in the show.

If its faders have no motors, a fader takes over when it passes the level on the screen. So nothing jumps when you change the page.

## Stream Deck with Companion

A Stream Deck works through [Bitfocus Companion](https://bitfocus.io/companion), version 4.3 or later, with the
[module for this console](https://github.com/sj-tech-sweden/companion-module-stagewire-console). It has ready-made keys for
executors, groups, presets, park, and a keypad for programming.

1. Download `stagewire-console-<version>.tgz` from the
   [latest release](https://github.com/sj-tech-sweden/companion-module-stagewire-console/releases/latest) of the module. In
   Companion, open **Modules** and import it.
2. In the console, choose **⋮ → Other devices** and switch on **Allow other devices**.
3. Choose **Only this computer, for Companion** when Companion runs on the same computer. Otherwise choose the network both are on.
4. Press **Add a device**.

<img src="images/devices.webp" width="420" alt="The address and code to type in Companion">

5. In Companion, add a connection to StageWire Console and type the address and the code.
6. Drag keys in from the **Presets** tab.

The keypad types on the command line of the window you used last, so the console has to be open on its own computer. While
**Store**, **Edit** or **Delete** is lit, a number and Enter is an executor, and `group 2` a group. All keys are explained in the
[help of the module](https://github.com/sj-tech-sweden/companion-module-stagewire-console/blob/main/companion/HELP.md).

## Phones, tablets and other computers

Anything with a browser on the same network can show the console and control it.

1. Choose **⋮ → Other devices**, switch on **Allow other devices** and pick the network.
2. Choose **Full control**, or **Playback only** for executors, master and tempo.
3. Press **Add a device**. Scan the code with the camera of the phone, or open the address and type the six digits.

The code works once, for five minutes. After that the device comes back by itself. Remove it from the list, and it is out at
once.

**What is sent is not encrypted.** Use the network of the lights, not one for guests, and never the internet. Nothing can get in
until you switch this on.

- When the device loses the connection it says so in red and tries again. The lights stay as they are, and a flash it held lets go.
- When the computer gets another address, devices need a new code. A fixed address avoids that.
- Set the phone to never turn its screen off while you use it.
