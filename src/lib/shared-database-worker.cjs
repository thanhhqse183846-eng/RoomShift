const { parentPort, workerData } = require('node:worker_threads');
let client;
let transaction;

async function execute({ operation, sql, args }) {
  if (operation === 'close') {
    if (transaction && !transaction.closed) await transaction.rollback();
    client?.close();
    return null;
  }
  // Initialize within the request error boundary so configuration/import errors
  // wake the caller instead of leaving it blocked until the timeout.
  if (!client) {
    const { createClient } = require(workerData.url.startsWith('file:') ? '@libsql/client' : '@libsql/client/http');
    client = createClient({ ...workerData, intMode: 'number' });
  }
  if (operation === 'exec') {
    const command = sql.trim().replace(/;$/, '').toUpperCase();
    if (/^BEGIN(?: IMMEDIATE| TRANSACTION)?$/.test(command)) {
      if (transaction) throw new Error('Nested transactions are not supported');
      transaction = await client.transaction('write');
      const enforcement = await transaction.execute('PRAGMA foreign_keys');
      if (enforcement.rows[0]?.foreign_keys !== 1) {
        await transaction.rollback();
        transaction = undefined;
        throw new Error('Shared database must enforce foreign keys');
      }
    } else if (command === 'COMMIT' || command === 'ROLLBACK') {
      if (!transaction) throw new Error('No active transaction');
      const current = transaction;
      transaction = undefined;
      if (command === 'COMMIT') await current.commit();
      else await current.rollback();
    } else {
      await (transaction || client).executeMultiple(sql);
    }
    return null;
  }
  const result = await (transaction || client).execute({ sql, args });
  // libSQL rows have numeric aliases; return the same column-keyed shape as node:sqlite.
  const rows = result.rows.map((row) => Object.fromEntries(result.columns.map((column) => [column, row[column]])));
  if (operation === 'all') return rows;
  if (operation === 'get') return rows[0];
  return { changes: result.rowsAffected, lastInsertRowid: Number(result.lastInsertRowid || 0) };
}

parentPort.on('message', async (message) => {
  const signal = new Int32Array(message.buffer, 0, 2);
  let response;
  try { response = { value: await execute(message) }; }
  catch (error) { response = { error: error.message }; }
  let bytes = Buffer.from(JSON.stringify(response));
  if (bytes.length > message.buffer.byteLength - 8) bytes = Buffer.from(JSON.stringify({ error: 'Database result exceeds transport limit' }));
  new Uint8Array(message.buffer, 8, bytes.length).set(bytes);
  Atomics.store(signal, 1, bytes.length);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
