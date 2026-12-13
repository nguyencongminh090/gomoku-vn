const { loadGomo } = require('./gomo-load'); const { CASES } = require('./cases'); const { libgomoCall } = require('./libgomo-map');
(async () => {
  const { mod, WorkerTransport, profileText } = await loadGomo();
  const c = CASES.find((x) => x.id === (process.argv[2] || 'wall-portal'));
  const call = libgomoCall(c); const units = [];
  const t = new WorkerTransport({ module: mod, profileText, sendCommand: (u) => { units.push(u); }, onEvent: () => {} });
  console.log(JSON.stringify(t.setRules(call.rules)), JSON.stringify(t.setOptions(call.options)), JSON.stringify(t.startSearch(call.position, call.limits)));
  console.log(units);
})();
