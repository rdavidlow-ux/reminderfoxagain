// restoring a backup that holds the settings too
const sleep = (t) => new Promise((r) => setTimeout(r, t));
await window.rf.backupNow(false);
await window.__rfx.openRestore(); await sleep(500);
document.querySelector('#rsList tr[data-i]').click(); await sleep(200);
document.getElementById('rsGo').click(); await sleep(500);
