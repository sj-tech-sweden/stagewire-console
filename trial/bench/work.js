// Runs after host.js, in any JavaScript: a console without an outside, for measuring how long the rules take.
// makeWork(show) gives { frame(i), command(i) }.
globalThis.makeWork = function (show, bars) {
  const nothing = JSON.stringify({ networks: [] });
  const io = {
    send() {}, save() {}, savePlaying() {}, lights() { return nothing; }, earlierShows() { return '[]'; }, keepShow() {}, earlierShow() { return ''; }, dropShow() {},
    midiPorts() { return '[]'; }, midiOpen() { return false; }, midiSend() {}, saveMidi() {}, sound() { return '{"inputs":[]}'; }, saveTimecode() {},
    http() {}, socketOpen() {}, socketSend() {}, socketClose() {}, saveStagewire() {}, computer() { return 'x'; },
    listen() { return ''; }, close() {}, trust() {}, random() { return '00'; }, hash() { return '00'; }, saveFixtures() {}, saveRemote() {},
  };
  let time = 100;
  const host = ConsoleHost.createHost(io, show, time);
  if (host.damaged) throw new Error('the show can not be read');
  const run = (command, args) => { const problem = host.engine.run(command, args); if (problem) throw new Error(command + ': ' + problem); };
  // As in a busy moment: colours that fade and two effects at once
  for (const exec of [1, 2, 3, 4, 5]) run('go', { exec });
  if (bars) { run('go', { exec: 8 }); host.frame(time += 0.02); run('go', { exec: 8 }); }
  const screen = 1;
  host.opened(screen, time);
  return {
    host,
    frame() { time += 0.02; return host.frame(time); },
    command(i) { host.message(screen, JSON.stringify({ type: 'command', n: i, command: 'level', args: { exec: 2, value: i % 100 } }), time); },
  };
};
