// Uitvoeren met: node --test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateCase } from './case.js'

const ok = { name: 'De Schim', age: '23', photo: null, avatar: 0, secret: 'Een geheim dat lang genoeg is.' }
const wrong = (change) => Object.keys(validateCase({ ...ok, ...change }))

test('een geldig dossier geeft geen fouten', () => {
  assert.deepEqual(wrong({}), [])
  assert.deepEqual(wrong({ age: 13 }), [])
  assert.deepEqual(wrong({ avatar: null, photo: 'data:image/jpeg;base64,AAAA' }), [])
})

test('elk fout veld wordt gemeld', () => {
  assert.deepEqual(wrong({ name: ' a ' }), ['name'])
  assert.deepEqual(wrong({ name: 'x'.repeat(25) }), ['name'])
  for (const age of ['', '12', '121', '20.5', '-20', 'twintig']) assert.deepEqual(wrong({ age }), ['age'])
  assert.deepEqual(wrong({ avatar: 6 }), ['photo'])
  assert.deepEqual(wrong({ photo: 'data:image/svg+xml,<svg/>' }), ['photo'])
  assert.deepEqual(wrong({ secret: ' '.repeat(20) }), ['secret'])
  assert.deepEqual(wrong({ secret: 'x'.repeat(281) }), ['secret'])
  assert.deepEqual(Object.keys(validateCase({})), ['name', 'age', 'photo', 'secret'])
})
