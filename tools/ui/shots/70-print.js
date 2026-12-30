// Print (0.9.9), with an item selected
await new Promise((r) => setTimeout(r, 600));
document.querySelector('#listView tbody tr[data-key] .c-desc').click();
window.__rfx.openPrint(); await new Promise((r) => setTimeout(r, 500));
