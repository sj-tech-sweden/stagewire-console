// Every app made with the same Electron has the same number (LC_UUID) in its program. macOS uses it to tell apps
// apart when it asks who may use the local network, so another app's answer could count for ours. This gives
// ours a number of its own. electron-builder runs it before it signs the app.
//   https://github.com/electron/electron/issues/55101
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const MACH_O_64 = 0xfeedfacf;
const LC_UUID = 0x1b;

function ownUuid(program, name) {
  const file = fs.readFileSync(program);
  if (file.readUInt32LE(0) !== MACH_O_64) throw new Error(`${program} is not a program for one kind of Mac`);
  let at = 32; // after the header come the commands
  for (let left = file.readUInt32LE(16); left; left--) {
    if (file.readUInt32LE(at) === LC_UUID) {
      const uuid = crypto.createHash('sha256').update(name).update(file.subarray(at + 8, at + 24)).digest().subarray(0, 16);
      uuid[6] = (uuid[6] & 0x0f) | 0x50;
      uuid[8] = (uuid[8] & 0x3f) | 0x80;
      uuid.copy(file, at + 8);
      return fs.writeFileSync(program, file);
    }
    at += file.readUInt32LE(at + 4);
  }
  throw new Error(`${program} has no LC_UUID`);
}

module.exports = async ({ electronPlatformName, appOutDir, packager: { appInfo } }) => {
  if (electronPlatformName !== 'darwin') return;
  const name = appInfo.productFilename;
  ownUuid(path.join(appOutDir, `${name}.app/Contents/MacOS/${name}`), `${appInfo.id} ${appInfo.version}`);
};
module.exports.ownUuid = ownUuid;
