// Drives the OPFS glue directly, with a memory of its own (this is a separate
// module instance from the engine's), to test conditional puts at the edge:
// two writes of the same size within one millisecond.
import * as glue from './rust/slatefs-web/js/glue.js';

const memory = new WebAssembly.Memory({ initial: 1 });
glue.opfs_init(memory);
const bytes = new Uint8Array(memory.buffer);

async function put(store, path, text, mode = 0, etag = '') {
  const data = new TextEncoder().encode(text);
  bytes.set(data, 0);
  const token = await glue.opfs_put_begin(store, path, mode, etag);
  glue.opfs_put_write(store, token, 0, data.length, 0);
  const done = await glue.opfs_put_commit(store, token);
  // the glue before ETag generations resolved to the mtime alone
  const [mtime, tag] = Array.isArray(done) ? done : [done, `${done}-${data.length}`];
  return { mtime, tag };
}

self.onmessage = async () => {
  try {
    await glue.opfs_destroy('test/etag');
    const store = await glue.opfs_open('test/etag');
    let sameMs = 0, rounds = 0;
    for (; rounds < 200; rounds++) {
      const path = `obj${rounds}`;
      const first = await put(store, path, 'boundary 0001');
      const second = await put(store, path, 'boundary 0002'); // same size
      if (first.mtime === second.mtime) sameMs++;
      if (first.tag === second.tag) throw new Error(`round ${rounds}: two writes share the ETag ${first.tag}`);
      let refused = false;
      try { await put(store, path, 'boundary 0003', 2, first.tag); } catch (e) { refused = e.code === 'Precondition'; if (!refused) throw e; }
      if (!refused) throw new Error(`round ${rounds}: a conditional put with a stale ETag passed`);
      await put(store, path, 'boundary 0003', 2, second.tag); // the current one passes
      // and a delete then a create of the same size changes it too
      await glue.opfs_delete(store, path);
      const again = await put(store, path, 'boundary 0004', 1);
      if (again.tag === second.tag) throw new Error(`round ${rounds}: a recreated object kept an old ETag`);
      if (sameMs >= 20) break;
    }
    glue.opfs_close(store);
    await glue.opfs_destroy('test/etag');
    self.postMessage({ ok: true, report: `${rounds + 1} rounds, ${sameMs} with both writes in the same millisecond` });
  } catch (e) {
    self.postMessage({ ok: false, error: String(e && e.stack || e) });
  }
};
