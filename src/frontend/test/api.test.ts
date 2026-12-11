import { afterEach, describe, expect, test, vi } from 'vitest'
import { ApiError, configureApiAuth, parseApiError, visitApi } from '../src/api'

const problem = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/problem+json' },
})
const trace = 'System.InvalidOperationException: database password=secret\n at Portal.Api.Save() in C:\\source\\Program.cs:line 42'
const anonymousFrames = [
  'at /workspace/api.js:10:2',
  'at file:///workspace/api.js:10:2',
  '/workspace/api.js:10:2',
  'file:///workspace/api.js:10:2',
  'at api.js:10:2',
  'at ./api.js:10:2',
  'at C:/workspace/api.js:10:2',
]

afterEach(() => { vi.unstubAllGlobals(); configureApiAuth(null) })

describe('safe API errors from real Responses', () => {
  test.each([
    [401, 'Tu sesión ha expirado. Inicia sesión nuevamente.'],
    [403, 'No tienes permiso para realizar esta acción.'],
    [404, 'No se encontró el recurso solicitado.'],
    [413, 'El archivo supera el máximo permitido de 10 MB.'],
    [409, 'La solicitud entra en conflicto con el estado actual.'],
    [400, 'La solicitud no es válida. Revisa los datos ingresados.'],
    [422, 'La solicitud no es válida. Revisa los datos ingresados.'],
    [500, 'No fue posible completar la operación. Inténtalo nuevamente.'],
  ])('status %i hides a technical ProblemDetails body', async (status, message) => {
    const error = await parseApiError(problem(status, { title: trace, detail: trace, errors: { request: [trace] }, stackTrace: trace }))
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(status)
    expect(error.message).toBe(message)
    expect(JSON.stringify(error)).not.toContain('password')
  })

  test('conflict uses the safe detail or title', async () => {
    expect((await parseApiError(problem(409, { title: 'Conflicto', detail: 'La visita ya fue aprobada.' }))).message).toBe('La visita ya fue aprobada.')
    expect((await parseApiError(problem(409, { title: 'La visita ya fue enviada.' }))).message).toBe('La visita ya fue enviada.')
  })

  test.each([
    'TypeError: Cannot read properties of undefined',
    'Error: database host=db.internal',
    'Traceback (most recent call last):',
    'at save (/workspace/api.js:10:2)',
    '<html>Internal server error</html>',
  ])('conflict rejects technical diagnostic text: %s', async detail => {
    expect((await parseApiError(problem(409, { detail }))).message).toBe('La solicitud entra en conflicto con el estado actual.')
  })

  test.each(anonymousFrames)('conflict rejects anonymous frame or source path: %s', async detail => {
    expect((await parseApiError(problem(409, { detail }))).message).toBe('La solicitud entra en conflicto con el estado actual.')
  })

  for (const status of [400, 422]) {
    test.each(anonymousFrames)(`validation ${status} rejects anonymous frame or source path: %s`, async frame => {
      const error = await parseApiError(problem(status, { errors: { objective: [frame, 'Completa el objetivo.'], request: [frame] } }))
      expect(error.message).toBe('Completa el objetivo.')
      expect(error.errors).toEqual({ objective: ['Completa el objetivo.'] })
      expect(JSON.stringify(error)).not.toContain(frame)
    })
  }

  test.each([400, 422])('status %i combines safe validation errors', async status => {
    const errors = { objective: ['El objetivo es obligatorio.'], endsAt: ['El término debe ser posterior al inicio.'] }
    const error = await parseApiError(problem(status, { title: 'Validation failed', errors }))
    expect(error.errors).toEqual(errors)
    expect(error.message).toBe('El objetivo es obligatorio. El término debe ser posterior al inicio.')
  })

  test('validation ignores malformed and technical entries', async () => {
    const error = await parseApiError(problem(400, { errors: { objective: ['Completa el objetivo.', trace], bad: 'invalid', empty: [42, null] } }))
    expect(error.errors).toEqual({ objective: ['Completa el objetivo.'] })
    expect(error.message).toBe('Completa el objetivo.')
  })

  test('500 only adds a structured incident ID, never detail or traceId', async () => {
    const error = await parseApiError(problem(500, { title: trace, detail: trace, incidentId: 'INC-1234', traceId: 'internal-trace' }))
    expect(error.message).toBe('No fue posible completar la operación. Inténtalo nuevamente. Incidente: INC-1234.')
    expect(error.message).not.toContain('internal-trace')
    expect((await parseApiError(problem(500, { incidentId: trace }))).message).not.toContain('Incidente:')
  })

  test.each(['text/plain', 'text/html', 'application/json'])('raw or malformed %s is never displayed', async contentType => {
    const error = await parseApiError(new Response(trace, { status: 409, headers: { 'Content-Type': contentType } }))
    expect(error.message).toBe('La solicitud entra en conflicto con el estado actual.')
  })

  test.each([{ body: null }, { body: [] }, { body: 'raw error' }, { body: { errors: null } }])('unexpected JSON shape falls back safely: $body', async ({ body }) => {
    expect((await parseApiError(problem(400, body))).message).toBe('La solicitud no es válida. Revisa los datos ingresados.')
  })

  test('request throws the parsed ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(problem(403, { detail: trace })))
    await expect(visitApi.list()).rejects.toMatchObject({ name: 'ApiError', status: 403, message: 'No tienes permiso para realizar esta acción.' })
  })

  test('network failures become a safe unavailability error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError(trace)))
    await expect(visitApi.list()).rejects.toMatchObject({ status: 0, message: 'El servicio no está disponible. Inténtalo nuevamente.' })
  })
})
