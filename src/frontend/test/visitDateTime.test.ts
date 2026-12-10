import { expect, test } from 'vitest'
import { fromChileFormParts, toChileFormParts } from '../src/visitDateTime.ts'

test('converts a UTC visit date to Chile summer time for the edit form', () => {
  expect(toChileFormParts('2026-12-10T13:32:00Z')).toStrictEqual({
    date: '2026-12-10',
    time: '10:32',
  })
})

test('converts Chile form time with summer offset',()=>{
 expect(fromChileFormParts('2026-12-10','10:32')).toBe('2026-12-10T13:32:00.000Z')
})

test('converts Chile form time with winter offset',()=>{
 expect(fromChileFormParts('2026-07-10','09:32')).toBe('2026-07-10T13:32:00.000Z')
})

test('uses Chile winter time when daylight saving time is not active', () => {
  expect(toChileFormParts('2026-07-10T13:32:00Z')).toStrictEqual({
    date: '2026-07-10',
    time: '09:32',
  })
})
