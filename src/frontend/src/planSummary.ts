import type {DashboardRow} from "./api"

export function summarize(rows:Pick<DashboardRow,'state'|'overdue'|'visits'>[]){
  const active=rows.filter(r=>r.state!=='cancelled')
  const total=active.length
  const approved=active.filter(r=>r.state==='approved').length
  const review=active.filter(r=>r.state==='review').length
  const overdue=active.filter(r=>r.overdue&&['open','returned'].includes(r.state)).length
  return {total,approved,review,overdue,pending:total-approved-review-overdue,
    percent:total?Math.round(1000*approved/total)/10:null,
    visits:new Set(active.flatMap(r=>r.visits)).size}
}
