import { useCallback, useEffect, useRef, useState } from 'react'
import { apiErrorMessage, notificationApi, visitApi } from './api'
import type { Notification, Visit } from './api'

export default function NotificationsPanel({ onOpenVisit,onOpenOpportunity }: { onOpenVisit?: (visit: Visit) => void; onOpenOpportunity?:(id:number)=>void }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[]>([])
  const [error, setError] = useState('')
  const [opening, setOpening] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const visitRequest = useRef<AbortController>(null)
  const refresh = useCallback(async () => {
    try {
      setItems(await notificationApi.list())
      setError('')
    } catch (e) { setError(apiErrorMessage(e)) }
  }, [])
  useEffect(() => {
    notificationApi.list().then(setItems).catch(e=>setError(apiErrorMessage(e)))
    const refreshWhenVisible=()=>{if(document.visibilityState==='visible')void refresh()}
    const timer=window.setInterval(refreshWhenVisible,30_000)
    document.addEventListener('visibilitychange',refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange',refreshWhenVisible)
      visitRequest.current?.abort()
    }
  }, [refresh])
  function close(restoreFocus = false) {
    visitRequest.current?.abort()
    visitRequest.current = null
    setOpening(false)
    setOpen(false)
    if (restoreFocus) trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') close(true)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  const unread = items.filter(x => !x.readAt).length
  const read = async (item: Notification) => {
    try {
      await notificationApi.markRead(item.id)
      setItems(list => list.map(n => n.id === item.id ? {...n, readAt:new Date().toISOString()} : n))
    } catch (e) { setError(apiErrorMessage(e)) }
  }
  const activate = async (item: Notification) => {
    setError('')
    const opportunityLink=item.link?.match(/^\/oportunidades\/([1-9][0-9]*)$/)
    if(opportunityLink&&onOpenOpportunity){close(true);onOpenOpportunity(Number(opportunityLink[1]));if(!item.readAt)await read(item);return}
    const visitLink = item.link?.match(/^\/(?:visitas\/|calendario\?visita=)([1-9][0-9]*)$/)
    if (!visitLink || !onOpenVisit) {
      if (!item.readAt) await read(item)
      return
    }
    if (visitRequest.current) return
    const request = new AbortController()
    visitRequest.current = request
    setOpening(true)
    try {
      const visit = await visitApi.get(Number(visitLink[1]), request.signal)
      if (request.signal.aborted) return
      close(true)
      onOpenVisit(visit)
      if (!item.readAt) await read(item)
    } catch (e) {
      if (!request.signal.aborted) setError(apiErrorMessage(e))
    } finally {
      if (visitRequest.current === request) {
        visitRequest.current = null
        setOpening(false)
      }
    }
  }
  return <div className="notifications" ref={root}>
    <button ref={trigger} className="bell" aria-label={`${unread} notificaciones sin leer`} aria-expanded={open} onClick={() => { if (open) close(); else { setOpen(true); void refresh() } }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 0 1 12 0c0 6 2 6 2 8H4c0-2 2-2 2-8ZM10 20a2.5 2.5 0 0 0 4 0M12 2v1" />
      </svg>{unread > 0 && <span>{unread}</span>}
    </button>
    {open && <section className="notification-popover">
      <div className="notification-head">
        <div><h2>Notificaciones</h2><small>{unread} sin leer</small></div>
        <button aria-label="Cerrar notificaciones" onClick={() => close(true)}>×</button>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="notification-list">{items.map(item =>
        <button key={item.id} className={item.readAt ? 'notification-item read' : 'notification-item'} disabled={opening} onClick={() => activate(item)}>
          <i/><span><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString('es-CL', {day:'numeric', month:'short', timeZone:'America/Santiago', hourCycle:'h23', hour:'2-digit', minute:'2-digit'})}</small></span>
        </button>
      )}{!items.length && !error && <div className="empty">No tienes notificaciones.</div>}</div>
    </section>}
  </div>
}
