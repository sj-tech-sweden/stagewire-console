# Work with StageWire

The console works by itself. If you plan your shows in [StageWire](https://github.com/sj-tech-sweden/stagewire), it can take the rig from
there, send back what you change at the desk, and light up its 3D view.

**In this guide:** [Connect](#connect) · [Bring in the rig](#bring-in-the-rig) ·
[Keep both the same](#keep-both-the-same) · [Light in the 3D view](#light-in-the-3d-view) ·
[Share your own fixtures](#share-your-own-fixtures)

## Connect

1. Choose **⋮ → StageWire** and type the address you open StageWire on in the browser. Press **Connect**.
2. The console shows a code. Press **Open StageWire**, and sign in if it asks you to.
3. Check that the page shows **the same code**, and choose **Allow**.

You stay signed in for 30 days after you last used it. **Sign out** is at the bottom of the same window.

| Your role in StageWire | What you can do from the console |
|---|---|
| Viewer | Bring in the rig |
| Manager or admin | Also send your changes to the rig, light up the 3D view, and send fixtures |

StageWire has to be a version that knows the console. If the connection fails with the right address, update StageWire first.

## Bring in the rig

1. Choose the job. You can search by title, venue or Stockwire id.
2. The console says what is in it: fixtures, trusses, and fixtures you have patched already.
3. Press **Bring in the rig**.

Fixtures come with their type, mode, address, place and truss. One that you patched by hand on the same address is taken as the
same one. If it has another name in StageWire, the console asks which one to keep. If StageWire doesn't know the channels of a fixture, choose its type in the [patch](patch.md#change-fixtures) afterwards.

**Undo** brings the old rig back.

## Keep both the same

You can change the rig in StageWire and in the console. Nothing goes either way until you say so, so a change in the plan never
surprises you during a show.

- **Rig changed in StageWire** at the top means that somebody changed the plan.
- **Not in StageWire yet** means that you changed something here.

Tap it, or choose **⋮ → StageWire**. The window shows what is new in both places. Press **Sync**, and both are the same.
The button says **Send to StageWire** or **Take the changes** when there is only something new on one side.

Names, addresses, types with their mode, places and trusses go both ways, and so do new and deleted fixtures. Fixture numbers, groups,
looks and cues are only in the console and stay as they are.

### What the channels do

StageWire's 3D view can only show a fixture when it knows which channel is the dimmer, red, pan and so on. The console knows that, so
**Sync** sends it for every type that has no 3D layout in the job yet. Before you press it, the window names those types.

A layout that is in StageWire already stays, unless you changed the channels of that type in the console or
[reset it](fixture-types.md#back-to-the-library). The window then says that it replaces the one in StageWire.

### When both changed the same

If you changed the address of a fixture and somebody else gave it another one in StageWire, the console shows both and asks which
one to keep. It asks for each thing by itself. **All from here** and **All from StageWire** answer everything at once.

![Two questions about the same fixture](images/stagewire-sync.webp)

It also asks when a fixture was deleted in StageWire, because deleting it here takes it out of your looks and cues too.

### Fixtures that are only here

The first time, fixtures that were in the show already stay **only here**, unless you choose something else. One that you add later is sent
with the next sync, or you can choose **Keep only here**, for example for the house lights. The same window can send it later.

### Good to know

- If fixtures don't fit on the addresses from StageWire, because a mode got bigger, the console suggests new ones after the sync. Nothing
  moves before you choose **Move them**, and StageWire gets the new addresses with your next sync. **Not now** leaves them as they are, and
  **Suggest new addresses** in the window asks again.
- A fixture whose new mode has too many channels for its address, at the end of a universe, comes in without an address. The window
  says which ones and suggests another address.
- **Undo** in the console takes back what changed in the console. What was sent is one step in the history of the job in StageWire,
  and can be undone there.
- If somebody changes the rig in StageWire while you press **Sync**, nothing is sent and the console shows you the new changes first.
- Towers are only in the console, because StageWire has none. Fixtures on a tower are sent with their place.
- A **Viewer** can take changes, but not send any.

## Light in the 3D view

Turn on **Live light** in the 3D view of the job. The console sends its light there for as long as somebody looks. The window in
the console says if anyone does.

## Share your own fixtures

A [fixture you made](fixture-types.md) can be used for planning in StageWire.

1. Choose **⋮ → My fixtures**.
2. Press the cloud with the arrow beside a fixture.

It is then under **Your own fixtures** in the fixture library of every job. Fixtures that others sent are at the bottom of the
window. **Get it** brings one to this console.

A fixture that **differs from StageWire** was changed in one of the two places. The cloud with the arrow up replaces the one in StageWire,
and the one with the arrow down replaces yours. The console asks before it replaces anything.
