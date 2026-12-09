import test from 'node:test'
import assert from 'node:assert/strict'
import { toChileFormParts } from '../src/visitDateTime.ts'

test('converts a UTC visit date to Chile summer time for the edit form', () => {
  assert.deepEqual(toChileFormParts('2026-12-10T13:32:00Z'), {
    date: '2026-12-10',
    time: '10:32',
  })
})

test('uses Chile winter time when daylight saving time is not active', () => {
  assert.deepEqual(toChileFormParts('2026-07-10T13:32:00Z'), {
    date: '2026-07-10',
    time: '09:32',
  })
})
