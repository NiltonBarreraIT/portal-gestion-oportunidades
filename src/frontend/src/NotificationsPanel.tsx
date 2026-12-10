import { useEffect, useState } from 'react'
import { apiErrorMessage, notificationApi } from './api'
import type { Notification } from './api'

export default function NotificationsPanel() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    notificationApi.list().then(setItems).catch(e => setError(apiErrorMessage(e)))
  }, [])
  const unread = items.filter(x => !x.readAt).length
  const read = async (item: Notification) => {
    if (item.readAt) return
    setError('')
    try {
      await notificationApi.markRead(item.id)
      setItems(list => list.map(n => n.id === item.id ? {...n, readAt:new Date().toISOString()} : n))
    } catch (e) { setError(apiErrorMessage(e)) }
  }
  return <div className="notifications">
    <button className="bell" aria-label={`${unread} notificaciones sin leer`} onClick={() => setOpen(x => !x)}>
      ♢{unread > 0 && <span>{unread}</span>}
    </button>
    {open && <section className="notification-popover">
      <div className="notification-head">
        <div><h2>Notificaciones</h2><small>{unread} sin leer</small></div>
        <button onClick={() => setOpen(false)}>×</button>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="notification-list">{items.map(item =>
        <button key={item.id} className={item.readAt ? 'notification-item read' : 'notification-item'} onClick={() => read(item)}>
          <i/><span><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString('es-CL', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}</small></span>
        </button>
      )}{!items.length && !error && <div className="empty">No tienes notificaciones.</div>}</div>
    </section>}
  </div>
}
