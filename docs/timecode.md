# Timecode

Run cues, looks, effects and fader moves in time with music. Choose **⋮ → Timecode**.

**In this guide:** [Choose where the time comes from](#choose-where-the-time-comes-from) · [Record](#record) ·
[Change the timeline](#change-the-timeline) · [Play](#play) · [Jumps and lost timecode](#jumps-and-lost-timecode) ·
[As a file](#as-a-file)

> Timecode has been tried with made-up signals and one recording of a real tape, not with a real sound card or in a show.
> Try your own setup well before you need it.

## Choose where the time comes from

![The timecode window with its setup](images/timecode-setup.webp)

Press **Source and setup**.

| Source | Use it for |
|---|---|
| **Its own clock** | Trying things out, and shows without a player |
| **MIDI timecode (MTC)** | A player or DAW that sends timecode over MIDI. Choose the MIDI device |
| **Sound timecode (LTC)** | Timecode as sound. Choose the [sound input and its channel](#sound-timecode-choose-the-input-and-channel) |

Then set **Frames per second** to the same as the player. If the player starts at 01:00:00:00 and you want to start at zero, type
`-3600` in the field for the shift.

The source is kept on this computer. The rest is in the show.

### Sound timecode: choose the input and channel

1. Choose the card under **Sound input**. The bar shows if sound comes in.
2. Leave **Channel** at **Find it automatically**, or choose the channel that has the timecode.

**Find it automatically** follows the first channel with timecode, and shows which one that is. Choose the channel yourself when:

- **Several channels have timecode.** The console then follows only the one you chose.
- **The timecode is on channel 17 or higher.** Finding it automatically only looks at channels 1 to 16. Dante and other large cards
  can have 64 channels or more. You can choose any channel up to 254.

Another sound input starts with finding the channel automatically again.

**On Windows** the console uses the sound inputs of Windows, not ASIO. Inputs that a card only offers through ASIO are not in the list.
Dante Virtual Soundcard has to run in WDM mode, which gives 16 channels as 8 stereo pairs. Send the timecode to one of
those in Dante Controller, and choose that pair under **Sound input**.

## Record

1. Press **Record**.
2. Start the player, or press **▶** for the console's own clock.
3. Close the window and run the show by hand. The time stays at the top.
4. Open Timecode again and press **Recording** to stop.

**What is recorded:** executors, presets, looks and effects, blackout, tempo, and moves of the faders. **What is not:** values you turn or type by hand.
Put those in a preset or a cue first.

## Change the timeline

![A recorded timeline, with one event open](images/timecode.webp)

Tap a line to change its time, what happens, and with what. **Now** gives it the time of the clock. **Try it** does it at once.
**In use** switches one off without deleting it.

- **Add** puts a new line at the time of the clock.
- A fader move is a curve. Its points can be changed one by one.
- Pick several lines to move them all by a part of a second, such as `-0.2`.

## Play

**Armed** means that the timeline works the lights. Press it for **Disarmed**, and only you do. The chip at the top always shows
the time and which of the two it is. For a larger one, put a [clock](screen.md#clocks) in your layout.

Your hands still work while it runs. A fader you take stays yours until the timeline's next move for it. Presets from the timeline
lie over the executors and under what you hold yourself.

## Jumps and lost timecode

| Setting | Choices |
|---|---|
| **When the time jumps** | Go to what should be on there, or do nothing and wait for the next event |
| **When the time is lost** | Keep the lights as they are, turn off what the timeline started, or start an executor |
| **It counts as lost after** | A quarter of a second to five seconds. Until then the timeline runs on |

## As a file

**Save as CSV** and **Add from a CSV file** are at the bottom of the setup. Use them to edit a long timeline in a spreadsheet.
