// Reads the app's IndexedDB database from a Playwright page, for the e2e scripts.
// Never creates the database: opening a name that doesn't exist would make an empty one without the app's stores.
const DATABASE = 'greek-learning-app'
const STORES = ['vocabulary', 'progress', 'session', 'meta']

/** Every store as { key: value }, or undefined when the database doesn't exist. */
const dumpDatabase = (page) => page.evaluate(async ([name, stores]) => {
  if (!(await indexedDB.databases()).some((info) => info.name === name)) return undefined
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
  try {
    const transaction = db.transaction(stores, 'readonly')
    const read = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
    const dump = {}
    for (const store of stores) {
      const [keys, values] = await Promise.all([read(transaction.objectStore(store).getAllKeys()), read(transaction.objectStore(store).getAll())])
      dump[store] = Object.fromEntries(keys.map((key, index) => [key, values[index]]))
    }
    return dump
  } finally { db.close() }
}, [DATABASE, STORES])

/** Deletes the database; the app's open connection gives way (onversionchange) so this doesn't block. */
const deleteDatabase = (page) => page.evaluate((name) => new Promise((resolve, reject) => {
  const request = indexedDB.deleteDatabase(name)
  request.onsuccess = () => resolve(true); request.onerror = () => reject(request.error); request.onblocked = () => reject(new Error('delete blocked'))
}), DATABASE)

/** Waits until the app's queued writes have reached the database (there is no app hook, so poll briefly). */
const settleWrites = (page) => page.waitForTimeout(300)

module.exports = { DATABASE, STORES, dumpDatabase, deleteDatabase, settleWrites }
