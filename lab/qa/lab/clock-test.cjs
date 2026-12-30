'use strict'
// Standalone fixture. Advance only this test process, never the host clock.
// Check strict verification before and after the receiver catches up.
const assert = require('node:assert/strict')
globalThis.openpgp = require('openpgp')
require('./box.js')
const RealDate = Date
let now = RealDate.now()
class FixtureDate extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])) }
  static now() { return now }
}
async function test() {
  const sender = await NTBox.identity(1), receiver = await NTBox.identity(2)
  const send = await NTBox.pair(sender, 2, receiver.pub)
  const read = await NTBox.pair(receiver, 1, sender.pub)
  now += 10000
  const start = now
  for (const seconds of [0, 1, 2, 5]) {
    now = start + seconds * 1000
    const packet = await NTBox.seal(send, {
      target: 2, clientId: crypto.randomUUID().replaceAll('-', ''), kind: 'text', text: 'clock fixture'
    })
    const row = { ...packet, nonce: packet.clientId, mine: false }
    now = start
    if (seconds) await assert.rejects(NTBox.open(read, row), /Signature creation time is in the future/)
    else assert.equal((await NTBox.open(read, row)).value, 'clock fixture')
    now += (seconds + 1) * 1000
    assert.equal((await NTBox.open(read, row)).value, 'clock fixture')
    await assert.rejects(NTBox.open(read, { ...row, commitment: '0'.repeat(64) }))
  }
  console.log('PASS strict message verification with 0/1/2/5 s clock skew, same packet on retry, incorrect digest still rejected')
}
globalThis.Date = FixtureDate
test().finally(() => { globalThis.Date = RealDate }).catch(e => { console.error(e.message); process.exitCode = 1 })
