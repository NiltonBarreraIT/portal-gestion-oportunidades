import { afterEach, expect, test, vi } from 'vitest'
import { visitApi } from '../src/api'
import type { VisitInput } from '../src/api'

const input: VisitInput = {
  clientId: 8, contactId: null, startsAt: '2026-12-10T09:00:00-03:00', endsAt: '2026-12-10T10:00:00-03:00',
  location: 'Santiago', objective: 'Revisar proyecto', plannedActivities: '', tasks: [{ title: 'Preparar propuesta', dueAt: null }],
}
afterEach(() => vi.unstubAllGlobals())

test.each(['create', 'update'] as const)('%s sends the seller and linked actions while stripping unrelated response data', async operation => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...input, id: 12, sellerId: 7, status: 0 })))
  vi.stubGlobal('fetch', fetch)
  const responseData = { ...input, assignmentIds: [13], sellerId: 7, managerId: 2, tasks: [{ title: 'Preparar propuesta', dueAt: null, assigneeId: 7 }] }
  const saved = operation === 'create' ? await visitApi.create(responseData) : await visitApi.update(12, responseData)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ ...input, assignmentIds: [13], sellerId: 7 })
  expect(saved.sellerId).toBe(7)
})

test('an update can explicitly remove all linked actions', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  await visitApi.update(12, { ...input, assignmentIds: [] })
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ ...input, assignmentIds: [] })
})

test('seller payload omits sellerId when none was selected', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ...input, id:12, sellerId:1, status:0 })))
  vi.stubGlobal('fetch',fetch)
  await visitApi.create(input)
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(input)
})

test('approval sends only additional task titles, due dates and selected assignments', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  const responseTasks = [{ title: 'Incluir costos', dueAt: null, assigneeId: 7 }]
  await visitApi.approve(12, responseTasks, [18, 22])
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ additionalTasks: [{ title: 'Incluir costos', dueAt: null }], additionalAssignmentIds: [18, 22] })
})

test.each(['requestChanges', 'reject'] as const)('%s sends only the decision reason', async operation => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  await visitApi[operation](12, 'Completar antecedentes')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ reason: 'Completar antecedentes' })
})
