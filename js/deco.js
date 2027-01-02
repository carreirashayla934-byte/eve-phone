// Decoupage paper pieces (vendor/decoupage, MIT © Akshit Tiwari). Loaded once, on first use.
let p; export const deco = () => p || (p = import('../vendor/decoupage/index.js').catch(() => {}));
deco();
